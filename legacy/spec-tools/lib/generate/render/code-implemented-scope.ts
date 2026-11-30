/**
 * 実装の範囲(`implemented`)の表(`app/src/domain/generated/implemented-scope.ts`)の生成器。
 *
 * `generate` は migration(DDL・ポリシー・権限・生成した RPC の本文)を範囲に関係なく全部書くが、**手書きのもの(手書きの本文を持つ関数・
 * 手書きの CHECK・手書きの DDL の表・手書きのビュー)は範囲の中の持ち主の分だけ**が木にある。実 DB を全表・全関数で見張る構造の突合は、この違いを自分では知らない。この表は**範囲の決定の写し**で、
 * 突合のテストは範囲を `product.md` から読み直さず、ここから読む(範囲の正が 2 つにならない)。
 *
 *   - 関数・CHECK・表・ビューの持ち主は、どれも**その data_table**(関数は宣言した表・CHECK は `checks[]` の表・ビューは `handWrittenViews` が名指す表)。
 *   - 範囲の中かは `scope/generation.ts` の `ownerScopeTest`(file を落とす判断と同じ 1 本)で決める。表の持ち主は `{ kind: 'table', id }`。
 *   - 関数の集合・鍵・本文の出どころは `code-data-table-functions.ts`(期待スキーマ表と同じ導出)。**期待表の関数の閉世界と同じ集合**になる。
 *
 * 規約どおりファイル I/O はせず、モデルから GeneratedSection を返す純粋関数である(scripts-code-quality.md)。
 * **アプリの語彙も、テスト ID も持たない。**
 */

import type { SpecModel } from '../../model/types.js';
import type { DocGenerator, GeneratedSection, GenerateContext } from '../../gen-kit/generator.js';
import type { DataTableSpec } from '../../model/data/types.js';
import type { ProductImplemented } from '../../model/product/implemented.js';
import type { ScopeOwner } from '../../kernel/scope-owner.js';
import { ownerScopeTest } from '../../scope/generation.js';
import { DEEP_FREEZE_HELPER, docComment, generatedFile, generatedHeader, renderLiteral } from '../../gen-kit/code-emit.js';
import { frozen } from '../../gen-kit/frozen-constants.js';
import { preconditionFailure } from '../../kernel/generator-precondition.js';
import { ddlPlanOf } from '../../sql/framework-tables.js';
import { foreignKeyName } from '../../sql/ddl-placement.js';
import { foreignKeyGuardTables, grantGuardTables, physicalTableName } from '../../sql/presence-guards.js';
import { canonicalArgs, compositeFunctionsOf, functionKey, tableDecls, type CompositeFunctionDecl, type FunctionBody } from './code-data-table-functions.js';

/** 表に載る関数 1 本。 */
export interface ImplementedFunctionEntry {
  readonly name: string;
  /** 引数の型の並び(**正準名**。鍵の括弧の中と同じ。`canonicalTypeName`)。 */
  readonly args: readonly string[];
  /** 帰属する表(期待スキーマ表のキーと同じ綴り)。 */
  readonly table: string;
  readonly body: FunctionBody;
  readonly inScope: boolean;
  /** この関数を実行するトリガの名前(昇順。期待スキーマ表の `triggers` と同じ導出)。無ければ空。 */
  readonly triggers: readonly string[];
}

/** 手書きの per-table オブジェクトの種類。 */
export type HandWrittenKind = 'table' | 'check' | 'view';

/** 手書きの per-table オブジェクト 1 つ(関数以外)。 */
export interface HandWrittenObjectEntry {
  readonly kind: HandWrittenKind;
  /** 帰属する表(物理名)。 */
  readonly table: string;
  /** オブジェクトの名前(`table` / `view` は表の名前・`check` は制約名)。 */
  readonly name: string;
  readonly inScope: boolean;
}

/** 手書きの per-table オブジェクトの鍵(`table:{表}` / `check:{表}.{制約名}` / `view:{表}`)。 */
export function handWrittenKey(kind: HandWrittenKind, table: string, name: string): string {
  return kind === 'check' ? `check:${table}.${name}` : `${kind}:${table}`;
}

/** 生成した文のうち、手書きの表が在るときだけ流れるもの 1 つ。 */
export interface ConditionalObjectEntry {
  readonly kind: 'foreign-key' | 'grant';
  /** 文を持つ表(外部キーは制約を張る表・権限はその表)。 */
  readonly table: string;
  readonly name: string;
  /** 存在ガードが待つ手書きの表(昇順)。 */
  readonly dependsOn: readonly string[];
  /**
   * この文を持つ生成 migration のファイル名(外部キーは制約を張る表の `ddl_migration`・権限は surface_spec の `grants_migration`)。
   * 宣言が無ければ null。**存在ガードは、この migration を流した 1 回だけ表の有無を見る** —— `dependsOn` の表を作る migration が
   * これより前に並んでいるときだけ、文は DB に在る(順序の比べは、消費側か後の検査が `carriedBy` で行う)。
   */
  readonly carriedBy: string | null;
  /** 待つ表が全部範囲の中か。**範囲の情報であって、DB にあることの表明ではない**(在るのは、待つ表の migration が `carriedBy` より前のときだけ)。 */
  readonly inScope: boolean;
}

/** 表の中身。 */
export interface ImplementedScopeData {
  readonly declared: boolean;
  readonly inScopeTables: readonly string[];
  readonly functions: Readonly<Record<string, ImplementedFunctionEntry>>;
  readonly functionsByName: Readonly<Record<string, readonly string[]>>;
  readonly handWrittenObjects: Readonly<Record<string, HandWrittenObjectEntry>>;
  readonly conditionalObjects: Readonly<Record<string, ConditionalObjectEntry>>;
}

/** 辞書順(コードポイント順)の比べ。環境の言語に依らない。 */
const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * 範囲の宣言と全 data_table から表の中身を導く(純関数。生成器のリテラルの元で、テストが直接読む)。
 *
 * @param tables 全 data_table
 * @param composites 保存点・受信の複合 RPC(`compositeFunctionsOf`)
 * @param domain ドメイン仕様
 * @param implemented 製品の宣言(キーが無ければ全部が範囲)
 * @param owners 持ち主の一覧(検査の仕分けと同じ 1 本)
 * @param handWrittenViews 手書きで残すビューの表(surface の `handWrittenViews` が名指す物理名)
 * @param grantsMigration 権限の migration のファイル名(surface_spec の `grants_migration`。宣言が無ければ null)
 */
export function implementedScopeOf(
  tables: readonly DataTableSpec[],
  composites: readonly CompositeFunctionDecl[],
  domain: SpecModel,
  implemented: ProductImplemented,
  owners: readonly ScopeOwner[],
  handWrittenViews: readonly string[] = [],
  grantsMigration: string | null = null,
): ImplementedScopeData {
  const inScope = ownerScopeTest(implemented, owners);
  const tableInScope = (spec: DataTableSpec): boolean => inScope({ kind: 'table', id: spec.id });
  const entries = new Map<string, ImplementedFunctionEntry>();
  for (const spec of tables) {
    const decls = tableDecls(spec, composites.filter((composite) => composite.table === spec.table).map((composite) => composite.fn), domain, tables);
    for (const { decl, body } of decls.functions) {
      const key = functionKey(decl);
      // 同じ鍵が 2 表にあれば**先に宣言した表を残す**(黙って後勝ちにしない)。宣言された関数の名前の二重は T1 が止める(導出した関数との衝突は見ない)。
      if (entries.has(key)) continue;
      entries.set(key, {
        name: decl.name,
        args: canonicalArgs(decl.args),
        table: spec.table,
        body,
        inScope: tableInScope(spec),
        triggers: decls.triggers.filter((trigger) => trigger.functionName === decl.name).map((trigger) => trigger.name).sort(byCode),
      });
    }
  }
  const handWritten = new Map<string, HandWrittenObjectEntry>();
  const put = (kind: HandWrittenKind, table: string, name: string, flag: boolean): void => {
    handWritten.set(handWrittenKey(kind, table, name), { kind, table, name, inScope: flag });
  };
  for (const spec of tables) {
    const plan = ddlPlanOf(spec, domain, tables);
    // 手書きの表 = DDL の設計図を持たない表(アプリ固有の内部テーブル)。手書きの CHECK = DDL が制約を作らないもの(`expression` が null。設計図が無い表は全部)。
    if (plan === null) put('table', spec.table, spec.table, tableInScope(spec));
    const unwritten = plan === null ? spec.checks.map((check) => check.name) : plan.declaredChecks.filter((check) => check.expression === null).map((check) => check.name);
    for (const name of unwritten) put('check', spec.table, name, tableInScope(spec));
  }
  for (const written of handWrittenViews) {
    const table = physicalTableName(written);
    const owner = tables.find((spec) => spec.table === table);
    put('view', table, table, owner === undefined ? true : tableInScope(owner));
  }
  // 存在ガードの下で出る生成物のうち、ガードが**手書きの表**を待つものだけを載せる(待つ表が生成物なら常に満たされる)。
  // ガードの対象は SQL を書く側と同じ関数(`presence-guards.ts`)から引く。
  const handWrittenTables = new Map(tables.filter((spec) => ddlPlanOf(spec, domain, tables) === null).map((spec) => [spec.table, spec] as const));
  const conditional = new Map<string, ConditionalObjectEntry>();
  const putConditional = (kind: ConditionalObjectEntry['kind'], table: string, name: string, guards: readonly string[], carriedBy: string | null): void => {
    const waits = guards.flatMap((guard) => handWrittenTables.get(guard) ?? []);
    if (waits.length === 0) return;
    conditional.set(`${kind}:${kind === 'grant' ? table : `${table}.${name}`}`, {
      kind,
      table,
      name,
      dependsOn: waits.map((spec) => spec.table).sort(byCode),
      carriedBy,
      inScope: waits.every(tableInScope),
    });
  };
  for (const source of tables) {
    if (source.ddlMigration !== undefined) {
      for (const fk of source.foreignKeys) {
        const name = foreignKeyName(source.table, fk.column);
        putConditional('foreign-key', source.table, name, foreignKeyGuardTables({ table: source.table, references: fk.references }), source.ddlMigration ?? null);
      }
    }
    putConditional('grant', source.table, source.table, grantGuardTables(source.table), grantsMigration);
  }
  const sorted = [...entries].sort(([a], [b]) => byCode(a, b));
  const byName = new Map<string, string[]>();
  for (const [key, entry] of sorted) byName.set(entry.name, [...(byName.get(entry.name) ?? []), key]);
  return {
    declared: implemented.declared,
    inScopeTables: tables.filter(tableInScope).map((spec) => spec.table).sort(byCode),
    functions: Object.fromEntries(sorted),
    functionsByName: Object.fromEntries([...byName].sort(([a], [b]) => byCode(a, b))),
    handWrittenObjects: Object.fromEntries([...handWritten].sort(([a], [b]) => byCode(a, b))),
    conditionalObjects: Object.fromEntries([...conditional].sort(([a], [b]) => byCode(a, b))),
  };
}

/** 表の型の宣言の字面(メンバーは固定で、一覧から作らないので、空の製品でも空のオブジェクト型にならない)。 */
const TYPE_LINES: readonly string[] = [
  docComment(['関数 1 本の範囲の情報。鍵は `name(引数の型)`(期待スキーマ表の関数の閉世界と同じ鍵)。']),
  'export interface ImplementedFunction {',
  '  readonly name: string;',
  '  /** 引数の型の並び(PostgreSQL の正準名。鍵の括弧の中と同じ)。 */',
  '  readonly args: readonly string[];',
  '  /** 帰属する表(期待スキーマ表のキーと同じ綴り)。 */',
  '  readonly table: string;',
  "  /** 本文の出どころ。generated = 生成器が書く(範囲に関係なく DB にある)/ hand-written = 製品が手で書く(範囲の中だけが木にある)。 */",
  "  readonly body: 'generated' | 'hand-written';",
  '  /** 帰属する表が範囲の中か。 */',
  '  readonly inScope: boolean;',
  '  /** この関数を実行するトリガの名前(昇順。無ければ空)。 */',
  '  readonly triggers: readonly string[];',
  '}',
  '',
  docComment(['関数以外の手書きの per-table オブジェクト 1 つ。鍵は `table:{表}` / `check:{表}.{制約名}` / `view:{表}`。']),
  'export interface HandWrittenObject {',
  "  readonly kind: 'table' | 'check' | 'view';",
  '  /** 帰属する表(物理名)。 */',
  '  readonly table: string;',
  '  readonly name: string;',
  '  /** 帰属する表が範囲の中か(手書きのオブジェクトは範囲の中の分だけが DB にある)。 */',
  '  readonly inScope: boolean;',
  '}',
  '',
  docComment(['生成した文のうち、手書きの表が在るときだけ流れるもの(存在ガードの下で出る外部キー・権限)。鍵は `foreign-key:{表}.{制約名}` / `grant:{表}`。']),
  'export interface ConditionalObject {',
  "  readonly kind: 'foreign-key' | 'grant';",
  '  /** 文を持つ表(外部キーは制約を張る表・権限はその表)。 */',
  '  readonly table: string;',
  '  readonly name: string;',
  '  /** 存在ガードが待つ手書きの表(昇順)。 */',
  '  readonly dependsOn: readonly string[];',
  '  /** この文を持つ生成 migration のファイル名(外部キーは制約を張る表の ddl_migration・権限は grants_migration。宣言が無ければ null)。 */',
  '  readonly carriedBy: string | null;',
  '  /** 待つ表が全部範囲の中か。範囲の情報であって、DB にあることの表明ではない: 文が在るのは、待つ表を作る migration が carriedBy より前に並ぶときだけ(存在ガードは流した 1 回だけ表を見る)。 */',
  '  readonly inScope: boolean;',
  '}',
  '',
  docComment(['実装の範囲の表。']),
  'export interface ImplementedScope {',
  '  /** `product.md` に `implemented` のキーがあるか。無ければ全部が範囲の中。 */',
  '  readonly declared: boolean;',
  '  /** 範囲の中の表(昇順。期待スキーマ表のキーと同じ綴り)。 */',
  '  readonly inScopeTables: readonly string[];',
  '  /** 宣言された全関数(鍵 `name(引数の型)` で引く)。 */',
  '  readonly functions: Readonly<Record<string, ImplementedFunction>>;',
  '  /** 関数名 → 鍵の並び(同じ名前の別の引数の型の関数は複数)。 */',
  '  readonly functionsByName: Readonly<Record<string, readonly string[]>>;',
  '  /** 手書きの CHECK・手書きの DDL の表・手書きのビュー(鍵で引く)。生成物のオブジェクトは載らない(範囲に関係なく在る)。 */',
  '  readonly handWrittenObjects: Readonly<Record<string, HandWrittenObject>>;',
  '  /** 手書きの表が在るときだけ流れる生成物(外部キー・権限)。待つ表が生成物のものは載らない(常に流れる)。 */',
  '  readonly conditionalObjects: Readonly<Record<string, ConditionalObject>>;',
  '}',
];

/** 表のファイル全体を組み立てる。 */
function renderFile(tables: readonly DataTableSpec[], data: ImplementedScopeData): string {
  return [
    generatedHeader(tables.map((spec) => spec.location.file)),
    '',
    ...DEEP_FREEZE_HELPER,
    '',
    ...TYPE_LINES,
    '',
    docComment([
      '実装の範囲の決定の写し(生成が使った決定と同じ 1 本から出る)。',
      '',
      '構造の突合のテストは、範囲を `product.md` から読み直さず、ここから読む。閉世界は 4 つに割れる:',
      '  1. `body: generated` の関数は、範囲に関係なく DB に在る(生成器が本文を書き、migration は全部出る)',
      '  2. `body: hand-written` で `inScope` の関数は DB に在る',
      '  3. `body: hand-written` で範囲の外の関数は DB に無い(関数も、`triggers` に挙げたトリガも)',
      '  4. ここに無い関数は DB に無い(この表が持つのは data_table が持つ関数だけ。公開スキーマの土台の関数は API の期待表が持つ)',
      '手書きの CHECK・手書きの DDL の表・手書きのビューは `handWrittenObjects` に載り、`inScope` が偽ならどれも DB に無い。',
      '手書きの表に宣言したもの(索引・外部キー・採番・トリガ)は、その表の手書きの DDL にあり、その表に従う。',
      '生成物でも、手書きの表が在るときだけ流れる文(その表を参照する外部キー・その表の権限)は `conditionalObjects` に載り、`inScope` が偽なら DB に無い。',
      '`declared: false`(キーが無い)なら、全部の表と関数が範囲の中である。',
    ]),
    `export const implementedScope: ImplementedScope = ${frozen(renderLiteral(data))};`,
    '',
  ].join('\n');
}

/**
 * 実装の範囲の表を生成するジェネレーター。出力は `app/src/domain/generated/implemented-scope.ts`(全体生成)。
 * **data_table が無い製品にも出す**(表も関数も空で、`declared` だけが載る)。突合のテストが表の有無で import を分けずに済み、題材の全部で同じ 1 本が在る。
 */
export const implementedScopeGenerator: DocGenerator = {
  id: 'code-implemented-scope',

  generate(model: SpecModel, ctx: GenerateContext): GeneratedSection[] {
    const scope = ctx.implementedScope;
    if (scope === undefined) {
      // 配線を忘れた組み立ての根が、黙って「全部が範囲」の表を書かないようにする(範囲を持たない文脈も `{ implemented: { declared: false }, owners: [] }` を明示する)。
      return preconditionFailure('C33', [
        {
          message: '組み立ての根が実装の範囲の決定(GenerateContext.implementedScope)を渡していないため、implemented-scope.ts を生成できません(配線の誤り)',
          suggestion: '組み立ての根が、検査が使った `implemented` と持ち主の一覧を文脈に載せる(範囲を持たない入口は `declared: false` を明示する)',
          counterexample: { missing: 'implementedScope' },
          location: { file: generatedFile(ctx.roots, 'implemented-scope.ts') },
        },
      ]);
    }
    const dataTables = ctx.dataTables;
    const tables = dataTables === undefined || !dataTables.available ? [] : dataTables.tables;
    const composites = dataTables === undefined || !dataTables.available ? [] : compositeFunctionsOf(model, ctx, dataTables);
    const data = implementedScopeOf(tables, composites, model, scope.implemented, scope.owners, (ctx.surface?.spec?.handWrittenViews ?? []).map((view) => view.table), ctx.surface?.spec?.grantsMigration ?? null);
    return [{ file: generatedFile(ctx.roots, 'implemented-scope.ts'), content: renderFile(tables, data), wholeFile: true }];
  },
};
