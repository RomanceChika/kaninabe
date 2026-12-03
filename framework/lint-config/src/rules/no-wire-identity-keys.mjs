/**
 * **`p_actor_*` を書くのは識別の口だけ**(S23。保証 `fw_wire_identity_sealed`)。
 *
 * DB の関数が信用する 2 つの値(`p_actor_id` / `p_actor_roles`)は、識別(`WireIdentity`)を受けた PostgREST の adapter の
 * 識別の口だけが書く。口が複数あると、1 か所の書き間違い(ロールに `system` を足す・`p_actor_id` を固定する)が権限の昇格になる。
 * この規則は 3 つを報告する。
 *
 *   1. `p_actor_` で始まる名前を持つ識別子・JSX の属性名・文字列リテラル・式の無いテンプレート・式の無いテンプレートの型
 *   2. 識別を開く口(`@kaninabe/runtime/actor/wire`)の import(静的・動的リテラル・式の無いテンプレートの動的 import・再輸出・型の import・import 型・
 *      `require(…)`・`import x = require(…)`)
 *   3. テストが識別を封じる口の import(`@kaninabe/runtime/testing/identity` の指定、または最後の 2 区切りが
 *      `testing/testing-seal` の相対の指定。拡張子は付いても付かなくてもよい。パスの解決はしない)
 *
 * **見ない下限**は、連結や変数で組んだ名前・文字列に書いた JSON・式を持つテンプレート・外から受けた引数の展開と、import の指定の側の
 * 連結・変数・式を持つテンプレート・`createRequire` の戻りを別名で呼ぶ形・正規化していない相対の指定(`../testing/./testing-seal`)である。
 * ここは実行時の拒否(adapter の `identityArgs` と、引数の表が識別を載せる関数への識別なしの口の拒否)が受け持つ。
 *
 * 免除は設定の側(`framework-identity-blocks.mjs`)が持つ: 鍵と識別を開く口は {@link WIRE_IDENTITY_HOMES} のファイルだけ、
 * テストの封じる口には免除が無い(規則の `doorOnly` はその 2 ファイルに、3 だけを見せる)。
 */

/**
 * 鍵と識別を開く口を書いてよいファイル(パッケージとファイルの組)。adapter の 2 つで、2 つ目は暫定(known-gaps)。
 *
 * @type {readonly { package: string, file: string }[]}
 */
export const WIRE_IDENTITY_HOMES = [
  { package: "framework/adapters/postgrest", file: "src/rpc/identity-args.ts" },
  { package: "framework/adapters/postgrest", file: "src/usecase/usecase.repository.ts" },
];

/** 識別の引数の名前。 */
const KEY = /^p_actor_/u;
/** 識別を開く口の指定。 */
const WIRE_SPECIFIER = "@kaninabe/runtime/actor/wire";
/** テストの封じる口の指定(パッケージの口)。 */
const DOOR_SPECIFIER = "@kaninabe/runtime/testing/identity";
/** テストの封じる口の相対の指定(最後の 2 区切りが `testing/testing-seal`。拡張子は任意)。 */
const DOOR_RELATIVE = /^\.\.?\/(?:.*\/)?testing\/testing-seal(?:\.[cm]?[jt]s)?$/u;

/**
 * テストの封じる口の指定かを返す。
 *
 * @param {string} specifier - import の指定
 * @returns {boolean} 当たるか
 */
function isDoor(specifier) {
  return specifier === DOOR_SPECIFIER || DOOR_RELATIVE.test(specifier);
}

/**
 * 指定の文字列を返す(文字列リテラルと、式の無いテンプレートリテラルだけ。それ以外は読まない)。
 *
 * @param {import("estree").Node | null | undefined} node - 指定の節
 * @returns {string | null} 文字列(読めなければ `null`)
 */
function literalText(node) {
  if (node?.type === "Literal") return typeof node.value === "string" ? node.value : null;
  if (node?.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis[0].value.cooked ?? null;
  return null;
}

/** @type {import("eslint").Rule.RuleModule} */
export const noWireIdentityKeys = {
  meta: {
    type: "problem",
    docs: { description: "p_actor_* と、識別を開く口・テストの封じる口の import を、識別の口の外に書かせない" },
    schema: [{ type: "object", properties: { doorOnly: { type: "boolean" } }, additionalProperties: false }],
    messages: {
      key: "`p_actor_*` を書くのは識別の口(adapter の `identityArgs`)だけである。識別は `WireIdentity` で渡し、`callWithIdentity` に任せる(S23)。",
      wire: "識別を開く口(`@kaninabe/runtime/actor/wire`)を import してよいのは adapter の識別の口だけである(S23)。",
      door: "テストが識別を封じる口(`@kaninabe/runtime/testing/identity`・`testing/testing-seal`)は本番のコードから引けない。免除は無い(S23)。",
    },
  },
  create(context) {
    const doorOnly = context.options[0]?.doorOnly === true;
    /**
     * 名前が識別の引数なら報告する(`doorOnly` では見ない)。
     *
     * @param {import("estree").Node} node - 報告する位置
     * @param {string} name - 名前
     */
    function key(node, name) {
      if (!doorOnly && KEY.test(name)) context.report({ node, messageId: "key" });
    }
    /**
     * import / 再輸出 / `require` の指定を見る(テストの封じる口は常に、識別を開く口は `doorOnly` でないときだけ)。
     * 指定は文字列リテラルか、式の無いテンプレートリテラルのときだけ読む(連結・変数・式を持つテンプレートは見ない下限)。
     *
     * @param {import("estree").Node | null | undefined} source - 指定(動的な式・指定なしは見ない)
     */
    function specifier(source) {
      const value = literalText(source);
      if (value === null) return;
      if (isDoor(value)) context.report({ node: source, messageId: "door" });
      else if (!doorOnly && value === WIRE_SPECIFIER) context.report({ node: source, messageId: "wire" });
    }
    return {
      Identifier: (node) => key(node, node.name),
      JSXIdentifier: (node) => key(node, node.name),
      Literal: (node) => typeof node.value === "string" && key(node, node.value),
      TemplateLiteral: (node) => node.expressions.length === 0 && key(node, node.quasis[0].value.cooked ?? ""),
      ImportDeclaration: (node) => specifier(node.source),
      ImportExpression: (node) => specifier(node.source),
      ExportNamedDeclaration: (node) => specifier(node.source),
      ExportAllDeclaration: (node) => specifier(node.source),
      TSImportType: (node) => specifier(node.argument?.literal ?? node.argument),
      TSExternalModuleReference: (node) => specifier(node.expression),
      CallExpression: (node) => node.callee.type === "Identifier" && node.callee.name === "require" && specifier(node.arguments[0]),
    };
  },
};
