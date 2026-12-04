/**
 * T29 **表は、その表を名指す生成 migration より前に作られる**(migrations.md §生成 migration の「空の DB に辞書順で当てて通る」)。
 *
 * Supabase は migration を**ファイル名の辞書順**で当てる。生成 migration のファイル名は仕様が宣言するので、番号の付け方を誤ると、
 * 手元の DB(歴史が積み上がっている)では何も起きないまま、**空の DB から作り直したときだけ**「その表は無い」で落ちる
 * (または、存在ガードつきの権限の migration が表より前に当たって、剥奪が静かに 1 行も出ない)。ここは宣言した名前だけで、それを前もって止める。
 *
 * ## 何を見るか
 *
 * 生成 migration(宣言した名前を持つもの)ごとに、それが名指す表を引き、**その表の最初の作成**より後ろに並ぶことを見る。
 *
 * | 生成 migration | 名指す表 |
 * |---|---|
 * | 表の DDL(`ddl_migration`) | トリガを持つ表だけ: 参照の欄が指す行を読む条件のトリガ(`refCheckOf` が生成できると判定したもの)の本文が読む相手の表 |
 * | `policies_migration` / `surface_migration` / `functions[].migration`(補助関数・トリガ・RPC・送信の上限) | 宣言を持つ表。加えて、**生成器が述語・本文の組み立てで問い合わせる表**(参照の鎖の親・ロールの束縛が指す集約・役の補助関数が読む実行者の表。`t29-named-tables.ts`) |
 * | 保存点の複合 RPC(usecase_spec の `saves[].migration`) | 手順(`steps[].op`)が書く集約の表 |
 * | 受信の RPC(external_spec の `migration`) | `event_id_table` と、`emits` が起こす遷移の集約の表 |
 * | 表の権限(surface_spec の `grants_migration`) | 全 data_table(権限は表が在るときだけ流す存在ガードつきなので、表より前に当たると**剥奪が出ない**) |
 *
 * 表の最初の作成は、宣言した `ddl_migration` と、**migration の置き場に既にあるファイルの本文のうち `create table` がその表を作るもの**の、辞書順で最も早いものである。
 * 手書きの migration が表を先に作ってきた歴史のある製品は、その手書きのファイルが最初の作成になるので、生成 migration の番号は自由に選べる。
 * 本文が表を作ると認めるのは、実際に実行される部分だけである(注釈・文字列・関数の本文の中の `create table` は根拠にしない。`do` ブロックの本体も、中の文が実行されるかが静的に決められないので根拠にしない。数えるのは最上位の文(`;` で区切り、先頭が `create table …` の形のもの)だけで、文の途中の字面や引用した識別子の中身は数えない。`sql/executable-sql.ts`)。
 * 作成が宣言にも本文にも見つからない表(作成の経路を読めない)は判定しない。
 *
 * ## 見ないもの
 *
 * - **外部キーによる表どうしの順序**。外部キーは両側のファイルに存在ガードつきで出るので、表の DDL どうしはどちらが先でもよい(T12)。
 *   ただし**参照の欄が指す行を読む条件のトリガ**を持つ表の DDL は、本文が相手の表の行の型を使うので、相手の表を名指す(上の表)。
 * - **列の順序**(再発行した DDL が足した列を、先の生成 migration が使う)。列の前後は SQL を実際に当てる段(`samples:db` と製品の `db` 段)が見る。
 * - **表を名指さない土台**(公開スキーマの土台。順序は T12)。
 *
 * 純関数であり throw しない。**アプリの語彙は 1 語も持たない。**
 */

import type { Finding } from '../../kernel/finding.js';
import type { SourceLocation } from '../../kernel/source-location.js';
import type { ExternalSpecModel } from '../../model/external/types.js';
import { isInbound } from '../../model/external/types.js';
import type { DataTableSpec, DataTableSpecModel } from '../../model/data/types.js';
import type { SurfaceSpecModel } from '../../model/surface/types.js';
import type { SpecModel } from '../../model/types.js';
import type { UsecaseSpecModel } from '../../model/usecase/types.js';
import type { PlatformProfile } from '../../model/product/platform-profile.js';
import { findEntitySpec } from '../../semantics/domain-lookup.js';
import { executableStatements } from '../../sql/executable-sql.js';
import { helperTables, policyTables, referenceTriggerTables, viewTables, type NamingContext } from './t29-named-tables.js';

/** この検証器の ID。 */
export const VERIFIER_ID = 'T29';

/** migration の置き場にあるファイル 1 本(名前と本文)。 */
export interface MigrationFile {
  readonly name: string;
  readonly text: string;
}

/** migration の置き場のファイルを全部引く読み手(io 層が作る。省略は「どのファイルも無い」)。 */
export type MigrationFiles = () => readonly MigrationFile[];

/** 置き場を読まない呼び手のための、空の置き場。 */
export const NO_MIGRATION_FILES: MigrationFiles = () => [];

/** 検査が読む宣言(裏づけの種類。無い・使えないものは undefined)。 */
export interface CreationOrderInput {
  readonly domain: SpecModel;
  readonly dataTables: DataTableSpecModel;
  /** プラットフォームの設定(ポリシー・ビュー・補助関数の述語を生成器と同じに組み立てて、名指す表を引く)。 */
  readonly platform: PlatformProfile;
  readonly usecases?: UsecaseSpecModel | undefined;
  readonly external?: ExternalSpecModel | undefined;
  readonly surface?: SurfaceSpecModel | undefined;
  /** 手書きの migration が表を先に作っていないかを引く、置き場のファイル(省略は無し)。 */
  readonly files?: MigrationFiles;
}

/** 名指す側の 1 本(宣言した名前・宣言の出どころ・名指す表・指摘の位置)。 */
interface Dependent {
  readonly migration: string;
  readonly origin: string;
  readonly tables: readonly string[];
  readonly location: SourceLocation;
}

/** 表の最初の作成(ファイル名と、宣言か本文か)。 */
interface Creation {
  readonly migration: string;
  readonly by: string;
}

/** 識別子 1 つ(引用した名か、しない名)。引用した名の中の `""` は 1 文字の `"`。 */
const IDENTIFIER = '(?:"((?:[^"]|"")*)"|([A-Za-z_][A-Za-z0-9_$]*))';

/** 識別子を比べる形にする(引用した名はそのまま・引用しない名は小文字に畳む。PostgreSQL と同じ)。 */
function folded(quoted: string | undefined, bare: string | undefined): string {
  return quoted === undefined ? (bare ?? '').toLowerCase() : quoted.replace(/""/g, '"');
}

/**
 * その本文が `public` の表 `table` を作るか(最上位の文の先頭が `create table [if not exists] [public.]{表}`)。
 *
 * 名の比べ方は PostgreSQL と同じである: 引用した名は大文字小文字を区別し、引用しない名は小文字に畳んで比べる(schema の側も同じ)。
 * 引用した `"Loans"` は `loans` とは別の表なので、作成と読まない(読むと、順の違反が偽の緑で消える)。
 */
function createsTable(statements: readonly string[], table: string): boolean {
  const head = new RegExp(`^create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?${IDENTIFIER}(?:\\s*\\.\\s*${IDENTIFIER})?(?=[\\s(]|$)`, 'i');
  return statements.some((statement) => {
    const found = head.exec(statement);
    if (found === null) return false;
    const [, firstQuoted, firstBare, secondQuoted, secondBare] = found;
    const hasSchema = secondQuoted !== undefined || secondBare !== undefined;
    const schema = hasSchema ? folded(firstQuoted, firstBare) : 'public';
    const name = hasSchema ? folded(secondQuoted, secondBare) : folded(firstQuoted, firstBare);
    return schema === 'public' && name === table;
  });
}

/** 集約の表(`entity` を持つ表)。 */
function tableOfEntity(dataTables: DataTableSpecModel, entity: string | undefined): string[] {
  if (entity === undefined) return [];
  return dataTables.tables.filter((table) => table.entity === entity).map((table) => table.table);
}

/**
 * 操作 ID(`{機械}.{イベント}` または `{集約}.create|update|delete`)が書く表。
 *
 * 引けない操作 ID(ドメインに無い)・表を持たない集約は空を返す。それは別の検査が error にしている —— 保存点の手順は Y1(接地)、
 * 受信の `emits` は X5(接地)、集約の表が無いのは T1 —— ので、ここでは重ねて言わない(表が引けない名指しは判定しない)。
 */
function tablesOfOperation(domain: SpecModel, dataTables: DataTableSpecModel, op: string): string[] {
  const head = op.split('.')[0] ?? '';
  for (const specs of domain.aggregates.values()) {
    if (specs.stateMachines.some((machine) => machine.machine === head)) return tableOfEntity(dataTables, specs.entity?.entity);
  }
  return tableOfEntity(dataTables, findEntitySpec(domain, head)?.entity);
}

/** 宣言を持つ表ごとの生成 migration(ポリシー・ビュー・関数)。 */
function tableDependents(table: DataTableSpec, context: NamingContext): readonly Dependent[] {
  const at = (pointer: string): SourceLocation => ({ ...table.location, pointer });
  const withOwn = (names: readonly string[]): readonly string[] => [...new Set([table.table, ...names])];
  return [
    ...(table.ddlMigration === undefined ? [] : [{ migration: table.ddlMigration, origin: `表 ${table.table} の ddl_migration(参照の欄が指す行を読む条件のトリガの本文)`, tables: withOwn(referenceTriggerTables(table, context)), location: at('ddl_migration') }]),
    ...(table.policiesMigration === undefined ? [] : [{ migration: table.policiesMigration, origin: `表 ${table.table} の policies_migration`, tables: withOwn(policyTables(table, context)), location: at('policies_migration') }]),
    ...(table.surfaceMigration === undefined ? [] : [{ migration: table.surfaceMigration, origin: `表 ${table.table} の surface_migration`, tables: withOwn(viewTables(table, context)), location: at('surface_migration') }]),
    ...table.functions.flatMap((fn) => (fn.migration === undefined ? [] : [{ migration: fn.migration, origin: `関数 ${fn.name}`, tables: withOwn(helperTables(fn, context)), location: at(`functions.${fn.name}.migration`) }])),
  ];
}

/** 全部の名指す側(宣言した名前を持つ生成 migration)。 */
function dependentsOf(input: CreationOrderInput): readonly Dependent[] {
  const { domain, dataTables } = input;
  const context: NamingContext = { domain, dataTables, platform: input.platform };
  const grants = input.surface?.spec?.grantsMigration;
  const allTables = dataTables.tables.map((table) => table.table);
  return [
    ...dataTables.tables.flatMap((table) => tableDependents(table, context)),
    ...(input.usecases?.usecases ?? []).flatMap((usecase) =>
      usecase.saves.map((save) => ({
        migration: save.migration,
        origin: `ユースケース ${usecase.name} の保存点 ${save.id}`,
        tables: [...new Set(save.steps.flatMap((step) => tablesOfOperation(domain, dataTables, step.op)))],
        location: { ...usecase.location, pointer: `saves.${save.id}.migration` },
      })),
    ),
    ...(input.external?.catalog?.integrations ?? []).filter(isInbound).map((integration) => ({
      migration: integration.migration,
      origin: `受信 ${integration.id}`,
      tables: [...new Set([...dataTables.tables.filter((table) => table.table === integration.eventIdTable || table.id === integration.eventIdTable).map((table) => table.table), ...tablesOfOperation(domain, dataTables, integration.emits)])],
      location: { ...(input.external?.catalog?.location ?? { file: 'external' }), pointer: `integrations.${integration.id}.migration` },
    })),
    ...(grants === undefined || input.surface?.spec === null || input.surface?.spec === undefined
      ? []
      : [{ migration: grants, origin: '表の権限(grants_migration)', tables: allTables, location: { ...input.surface.spec.location, pointer: 'grants_migration' } }]),
  ];
}

/** 表ごとの最初の作成(宣言した `ddl_migration` と、置き場の本文で表を作るファイルの、辞書順で最も早いもの)。 */
function firstCreations(tables: readonly string[], dataTables: DataTableSpecModel, files: readonly MigrationFile[]): ReadonlyMap<string, Creation> {
  const result = new Map<string, Creation>();
  for (const name of tables) {
    const candidates: Creation[] = [
      ...(dataTables.tables.find((table) => table.table === name)?.ddlMigration === undefined ? [] : [{ migration: dataTables.tables.find((table) => table.table === name)?.ddlMigration ?? '', by: 'ddl_migration の宣言' }]),
      ...files.filter((file) => createsTable(executableStatements(file.text), name)).map((file) => ({ migration: file.name, by: '置き場のファイルの本文' })),
    ];
    const first = candidates.sort((a, b) => (a.migration < b.migration ? -1 : a.migration > b.migration ? 1 : 0))[0];
    if (first !== undefined) result.set(name, first);
  }
  return result;
}

/**
 * 表の最初の作成より前に当たる生成 migration を全部指す。
 *
 * @param input 宣言(ドメイン・data_table・使える裏づけ)と、置き場のファイルの読み手
 * @returns 違反のリスト(名指す側 1 本 × 表 1 つにつき 1 件)
 */
export function verifyCreationOrder(input: CreationOrderInput): Finding[] {
  if (!input.dataTables.available) return [];
  const dependents = dependentsOf(input);
  const named = [...new Set(dependents.flatMap((dependent) => dependent.tables))];
  if (named.length === 0) return [];
  const creations = firstCreations(named, input.dataTables, (input.files ?? NO_MIGRATION_FILES)());
  return dependents.flatMap((dependent) =>
    dependent.tables.flatMap((table) => {
      const creation = creations.get(table);
      if (creation === undefined || dependent.migration >= creation.migration) return [];
      return [lateCreation(dependent, table, creation)];
    }),
  );
}

/** 表より前に当たる生成 migration の指摘。 */
function lateCreation(dependent: Dependent, table: string, creation: Creation): Finding {
  return {
    verifier: VERIFIER_ID,
    severity: 'error',
    message:
      `${dependent.origin} の ${dependent.migration} は、表 ${table} の最初の作成 ${creation.migration}(${creation.by})より前に当たります` +
      '(空の DB に辞書順で当てると、表がまだ無い)',
    location: dependent.location,
    suggestion:
      `表 ${table} を作る ${creation.migration} の番号を、${dependent.migration} より前にする(作るファイルに、このファイルより前の番号を付ける。` +
      '宣言した名前を付け替え、`generate` し直して古い名前の生成ファイルを消す)。' +
      'コミット済みの migration を付け替えると C23(`check:migrations`)が赤にするので、**まだどの永続環境にも当てていないものに限り**、' +
      '旧名ごとに `migration-renames.tsv` へ 1 行(old / new / reason。削除は new を `-`)書く。当てたことのあるものの付け替えは扱えない' +
      '(migrations.md §空の DB に辞書順で当てて通る)',
    counterexample: { table, migration: dependent.migration, first_creation: creation.migration },
  };
}
