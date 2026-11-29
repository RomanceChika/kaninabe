/**
 * 仕組み側の設定(`framework-source.mjs`)のうち、**手で書く `src` に掛ける規則の免除を持つ 2 つのブロック**。
 *
 * - `layer/no-module-state`: 要求を受ける `src` に掛け、例外は表の行だけ。
 * - `layer/no-wire-identity-keys`: `p_actor_*` と、識別を開く口・テストの封じる口の import を `src` で禁じる。
 *   鍵と識別を開く口の免除は**鍵を書くファイル**(表 `WIRE_IDENTITY_HOMES`)だけで、テストの封じる口の import には免除が無い。
 *
 * `framework-source.mjs` が 300 行を保つための置き場であり、2 つの関数は `framework-source.mjs` から再輸出される。
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FRAMEWORK_MODULE_STATE_ROWS } from "./rules/module-state-table.mjs";
import { WIRE_IDENTITY_HOMES } from "./rules/no-wire-identity-keys.mjs";

/** テスト本体（行数上限と JSDoc 必須の対象外。製品側と同じ線）。 */
export const FRAMEWORK_TEST_FILES = ["src/**/*.test.ts", "src/**/__tests__/**"];

/** 手で書く `src` のファイル。 */
const SRC_FILES = ["src/**/*.{ts,tsx,mts,cts,js,mjs,cjs}"];

/**
 * 設定の置き場のパッケージの根が、表のパッケージに当たるかを返す(置き場の末尾が一致するものだけ。別のパッケージの同じ相対パスは当たらない)。
 *
 * @param {string} configUrl - パッケージの `eslint.config.mjs` の `import.meta.url`
 * @param {string} packageDir - リポジトリルートからのパッケージの根
 * @returns {boolean} 当たるか
 */
function isPackage(configUrl, packageDir) {
  const root = dirname(fileURLToPath(configUrl)).split("\\").join("/");
  return root === packageDir || root.endsWith(`/${packageDir}`);
}

/**
 * 設定を当てるパッケージの根から、`layer/no-module-state` の行(そのパッケージの行だけ。`file` は絶対パス)を求める。
 *
 * @param {string | URL | undefined} configUrl - パッケージの `eslint.config.mjs` の `import.meta.url`
 * @param {readonly { package: string, file: string, name: string, why: string }[]} rows - 行の表
 * @returns {{ file: string, name: string, why: string }[]} 規則の `allow` に渡す行
 */
export function moduleStateRows(configUrl, rows = FRAMEWORK_MODULE_STATE_ROWS) {
  if (configUrl === undefined) return [];
  const root = dirname(fileURLToPath(configUrl));
  return rows
    .filter((row) => isPackage(configUrl, row.package))
    .map((row) => ({ file: join(root, row.file), name: row.name, why: row.why }));
}

/**
 * 設定を当てるパッケージの根から、識別の鍵を書いてよいファイル(そのパッケージの行の `file`)を求める。
 *
 * @param {string | URL | undefined} configUrl - パッケージの `eslint.config.mjs` の `import.meta.url`
 * @param {readonly { package: string, file: string }[]} homes - 免除の表(`WIRE_IDENTITY_HOMES`)
 * @returns {string[]} そのパッケージの根からの相対パス(置き場を渡さない呼び手には空)
 */
export function wireIdentityExemptions(configUrl, homes = WIRE_IDENTITY_HOMES) {
  if (configUrl === undefined) return [];
  return homes.filter((home) => isPackage(configUrl, home.package)).map((home) => home.file);
}

/**
 * **サーバーのモジュールの最上位に可変の値を置かない**(`layer/no-module-state`。点検 13 回目 B13-2)のブロック。実行時に要求を受ける `src` に掛ける。例外は表の行だけ。
 * 検査の道具 `@kaninabe/lint-config` の表(`src/*.mjs`・`src/rules/**`)は要求を受けないので外す。
 *
 * @param {object} layer - 規則のプラグイン
 * @param {string | URL | undefined} configUrl - パッケージの `eslint.config.mjs` の `import.meta.url`
 * @returns ESLint のフラット config の 1 ブロック
 */
function moduleStateBlock(layer, configUrl) {
  return {
    files: SRC_FILES,
    ignores: [...FRAMEWORK_TEST_FILES, "src/*.mjs", "src/rules/**"],
    plugins: { layer },
    rules: { "layer/no-module-state": ["error", { allow: moduleStateRows(configUrl) }] },
  };
}

/**
 * **`p_actor_*` を書くのは識別の口だけ**(`layer/no-wire-identity-keys`。S23)のブロック。
 *
 * 1 つ目は `src` の全体に鍵・識別を開く口の import・テストの封じる口の import を見せ、鍵を書く 2 ファイルだけを外す。
 * 2 つ目はその 2 ファイルに、**テストの封じる口の import だけ**を見せる(免除は無い)。検査の道具の表(`src/*.mjs`・`src/rules/**`)とテストは対象外。
 *
 * @param {object} layer - 規則のプラグイン
 * @param {string | URL | undefined} configUrl - パッケージの `eslint.config.mjs` の `import.meta.url`
 * @returns ESLint のフラット config のブロック(免除が無いパッケージでは 1 つ)
 */
function wireIdentityBlocks(layer, configUrl) {
  const homes = wireIdentityExemptions(configUrl);
  const ignores = [...FRAMEWORK_TEST_FILES, "src/*.mjs", "src/rules/**"];
  const full = { files: SRC_FILES, ignores: [...ignores, ...homes], plugins: { layer }, rules: { "layer/no-wire-identity-keys": "error" } };
  if (homes.length === 0) return [full];
  return [full, { files: homes, plugins: { layer }, rules: { "layer/no-wire-identity-keys": ["error", { doorOnly: true }] } }];
}

/**
 * 状態の規則と識別の鍵の規則のブロックを並べて返す(`frameworkSourceConfig` の関数の長さを保つための 1 本)。
 *
 * @param {object} layer - 規則のプラグイン
 * @param {string | URL | undefined} configUrl - パッケージの `eslint.config.mjs` の `import.meta.url`
 * @returns ESLint のフラット config のブロック
 */
export function stateAndIdentityBlocks(layer, configUrl) {
  return [...wireIdentityBlocks(layer, configUrl), moduleStateBlock(layer, configUrl)];
}
