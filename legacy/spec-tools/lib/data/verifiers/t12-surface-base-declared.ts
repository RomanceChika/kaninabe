/**
 * T12 のうち **公開スキーマの土台の宣言**(閉世界)の検査。
 *
 * 公開スキーマに関数・ビューを作る生成 migration が 1 本でもある系は、土台の宣言を**ちょうど 1 つ**持たなければならない:
 * (a) `surface_base_migration`(土台を生成する)か、(b) `hand_written_base`(土台を手書きの migration が持つ)。
 * 連番の前後は `t12-surface-base.ts`(a・b 共通)、(a) の名前の形は `t12-surface-naming.ts` が見る。ここが見るのは次の 8 つ(手書きの土台の連番だけは、本文を読んで決まるのでここが見る)。
 *
 * | 何 | なぜ |
 * |---|---|
 * | どちらも宣言が無い(surface_spec のファイルが無い系を含む) | 空の DB に順に当てると、スキーマがまだ無く、最初の `create or replace function {公開スキーマ}.…`(や `{公開スキーマ}.session_alive()` を呼ぶポリシー)がその場で落ちるのに、verify は緑になる。「宣言しないなら何も見ない」と読むと、宣言の無さが免除になる。名指すのは**スキーマを必要とする一番早い**生成 migration で、直し方は (a) と (b) の 2 つ |
 * | (a) と (b) の両方 | どちらが土台か読めない。生成物にするなら (b) を、手書きのままなら (a) を消す |
 * | (b) の `migrations` のファイルが置き場に無い・生成 migration の名前 | 「手書きの土台はそこにある」という宣言が事実でなければ、宣言が免除の言い訳になる。生成 migration と同じ名前は、同じファイルを生成物と手書きの両方にする宣言である。置き場そのものが無い構成(読み手が何も読めない)では、手書きの形は常に error。ファイルの指摘が 1 つでもあれば、和集合の指摘は重ねない |
 * | (b) の本文の**和集合**が公開スキーマを**最上位の文として**作らない | 名指したファイルが別物(スキーマを作らない)なら、土台は実際には無い。数えるのは最上位の SQL だけで、文字列リテラル・ドル引用の本体(`do $$ … execute 'create schema api' … $$`。タグは `$f1$` のように数字も含められる)・コメントの中は数えない。識別子は PostgreSQL に従い、引用符なしを小文字に畳み、引用符つきは区別する(`"API"` は `api` ではない)。スキーマが無いときは、スキーマの指摘だけを出す |
 * | (b) の和集合が土台の関数(`apiBaseFunctions` の全部)を、スキーマ修飾した最上位の文として作らない | スキーマだけ作るファイルでは、生成 migration が呼ぶ `actor_id` / `is_end_user` / `session_alive` が無く、空の DB に当てた時点でポリシーや RPC が落ちる。関数の名前の正は `apiBaseFunctions` の 1 か所(ここに綴りを書き写さない)。`set search_path` のあとの修飾の無い `create function actor_id()` は数えない。**読めるのはここまで** —— 関数の本文・権限など土台の中身は実 DB の突合(`api-parity`)が見る |
 * | (b) のファイルが、作るものに対して遅れている | スキーマを作るファイルは、スキーマを要るどの生成 migration よりも前。土台の関数 F を作るファイルは、**作成時に F を要る**生成 migration(`SchemaMigration.needs`。ビルダーの隣の宣言が正で、`creation-needs-parity` が生成 SQL と突き合わせる)より前。`create policy` と `language sql` は作成時に名前を解決するが、plpgsql の本体は実行時なので、適用済みの RPC を採番し直さずに後から足りない関数のファイルを足せる。作るものごとに**それを最初に作るファイル**(一覧のうち連番が一番早いもの)だけを見る(後のファイルの `create schema if not exists` / `create or replace function` の言い直しは順序を縛らない。言い直しも作成の受け持ちには数える)。指摘は作るものごとに 1 件で、相手は一番早い 1 本を名指す |
 * | (b) の読む範囲(限界) | **文の先頭の語が** `create schema [if not exists] {名前}` / `create [or replace] function {スキーマ}.{名前}(` の最上位の文だけを読む(文は、文字列・ドル引用・コメント・引用符つき識別子の外の `;` で区切る)。引用符つき識別子の中身や文の途中の `create` は作成ではない。`drop`・`alter … rename`・`alter … set schema` はモデル化しない(実 DB に対する突合の側のテストが見る)。`create schema authorization {ロール}`(名前を省く形)と `do` ブロック・`execute` を通した作成は読まない(数えない側に倒す)。空白は PostgreSQL のもの(space・タブ・改行・復帰・改ページ・垂直タブ)だけで、先頭の BOM(U+FEFF)は空白ではないので閉じる側に倒れる。psql のメタ行(`\\i` など)は SQL ではない |
 * | (b) のどのファイルも、スキーマも土台の関数も作らない | 一覧は土台を成すファイルだけを並べる場所である。無関係なファイルを置く場所にしない(ファイルを名指す) |
 *
 * ## 免除の口を持たない
 *
 * warning にも、免除の切り替えにも、宣言を求めない構成にもしない。歴史のある DB(生成の土台より前の連番がもう取れない)は、
 * 宣言しないのではなく (b) で名指す —— 手書きの土台を**持つ**ことを宣言として言わせるのが、この検査の要である。
 * 宣言が無いときの指摘は、surface_spec が読めなかった(阻害)とき以外は、ファイルが無い系でも出す。
 *
 * 判定は入力に対して決まる(名指したファイルの本文は、呼び手が渡す読み手(`MigrationTextReader`)で引く。ファイルを直に読まない)。
 * 出力以外に変わるのは `seen` だけで、手書きの土台の名前を**指摘が無いときに限り**足す(生成 migration の名前を名指した指摘では足さない
 * —— 同じ原因を、ほかの検査の重複の指摘が重ねて言わないため)。
 */

import type { Finding } from '../../kernel/finding.js';
import type { SourceLocation } from '../../model/types.js';
import type { SurfaceSpec } from '../../model/surface/types.js';
import type { ProductRoots } from '../../model/product/types.js';
import { specPath } from '../../model/product/paths.js';
import { normalize } from '../../sql/sql-code-view.js';
import type { SchemaMigration } from './t12-surface-schema-migrations.js';
import { absent, clashing, idle, lateFindings, missingFunction, missingSchema, type Creation, type ListedFile } from './t12-surface-base-findings.js';
import { sequenceOf, t12Finding } from './t12-surface-views.js';

/**
 * migration の置き場から、ファイル名で本文を引く読み手(無ければ null)。
 *
 * 何も読めない既定(`NO_MIGRATION_TEXT`)は「どのファイルも無い」になる —— 読み手を渡し忘れた呼び方が、名指したファイルを黙って実在と読まない。
 */
export type MigrationTextReader = (name: string) => string | null;

/** 何も読めない読み手(既定。読み手を渡さない呼び方は、名指したファイルが全部無いものとして扱われる)。 */
export const NO_MIGRATION_TEXT: MigrationTextReader = () => null;

/** 土台の宣言を見る材料。 */
export interface BaseDeclarationInput {
  /** 読み込み済みの surface_spec の宣言(ファイルが無い・読めないときは null)。 */
  readonly spec: SurfaceSpec | null;
  /** surface_spec を採っているのに渡せない(阻害)。true のとき、宣言が無いと読まない。 */
  readonly surfaceBlocked: boolean;
  /** 公開スキーマに関数・ビューを作る生成 migration の全数(`surfaceSchemaMigrations`。早い順に並べて渡す)。 */
  readonly needing: readonly SchemaMigration[];
  /** 外に出すスキーマの名前。 */
  readonly exposedSchema: string;
  /** 土台の関数の名前(`apiBaseFunctions` の全部。手書きの土台が作るべき関数)。 */
  readonly baseFunctions: readonly string[];
  /** 製品が宣言した根(surface_spec の置き場と migration の置き場の道案内)。 */
  readonly roots: ProductRoots;
  /** 既に使われている migration 名(出どころつき)。手書きの土台の名前を足す(ほかの生成物が同じ名前を宣言したら重複として見える)。 */
  readonly seen: Map<string, string>;
  /** 置き場の本文の読み手。 */
  readonly read: MigrationTextReader;
}

/** 判定の中身が使う、置き場の道案内を足した材料。 */
interface Grounds extends BaseDeclarationInput {
  /** surface_spec の置き場(ファイルが無いときの指摘の位置)。 */
  readonly specFile: string;
  /** migration の置き場(道案内に出す相対パス)。 */
  readonly migrationsDir: string;
}

/**
 * 土台の宣言(どちらか 1 つ・手書きの土台の接地)を見る。
 *
 * @param input 材料
 * @returns 違反のリスト(連番の前後は `checkSurfaceBaseOrder` が見る)
 */
export function checkBaseDeclaration(input: BaseDeclarationInput): Finding[] {
  const grounds: Grounds = { ...input, specFile: specPath(input.roots, 'backend/surface.md'), migrationsDir: input.roots.migrations };
  const { spec } = input;
  const location: SourceLocation = spec?.location ?? { file: grounds.specFile };
  if (spec?.surfaceBaseMigration !== undefined && spec.handWrittenBase !== undefined) return [bothDeclared(location), ...groundHandWritten(spec, grounds)];
  if (spec?.handWrittenBase !== undefined) return groundHandWritten(spec, grounds);
  if (spec?.surfaceBaseMigration !== undefined || input.surfaceBlocked) return [];
  const first = input.needing[0];
  return first === undefined ? [] : [undeclared(first, grounds, location)];
}

/** どちらも宣言が無い。 */
function undeclared(first: SchemaMigration, input: Grounds, location: SourceLocation): Finding {
  const schema = input.exposedSchema;
  return t12Finding({
    message:
      `公開スキーマ ${schema} に関数・ビューを作る生成 migration が ${input.needing.length} 本あるのに、土台の宣言がありません` +
      `(一番早いのは ${first.migration}(${first.origin}))`,
    location: { ...location, pointer: 'surface_base_migration' },
    suggestion:
      `surface_spec(${input.specFile})に次のどちらかを 1 つだけ宣言する(スキーマが無い空の DB では、その生成 migration の最初の文が落ちる)。` +
      `(a) 土台を生成する: surface_base_migration: {14 桁の連番}_${schema}_base.sql(連番は ${first.migration} より小さくする)。` +
      '(b) 土台を手書きの migration が持つ(歴史のある DB で、生成の土台より前の連番がもう取れない): ' +
      'hand_written_base: { migrations: [<ファイル名>, …], reason: <根拠> }(土台を成す手書きの migration のファイル名を並べる)を書く',
    counterexample: {
      earliest: first.migration,
      origin: first.origin,
      count: String(input.needing.length),
      expected: `{14 桁}_${schema}_base.sql`,
    },
  });
}

/** (a) と (b) の両方がある。 */
function bothDeclared(location: SourceLocation): Finding {
  return t12Finding({
    message: 'surface_base_migration と hand_written_base が両方宣言されています',
    location: { ...location, pointer: 'hand_written_base' },
    suggestion:
      '土台は生成か手書きかのどちらか 1 つである(どちらが土台か読めない)。' +
      '生成物にするなら hand_written_base を消す。手書きの migration が持つなら surface_base_migration を消す',
  });
}

/**
 * (b) の `migrations` を、読める範囲で接地する。ファイルごとに(実在・生成 migration の名前でない)、読めたファイルの本文の和集合で
 * (最上位でスキーマと土台の関数を作る・どのファイルも作成を受け持つ)。
 */
function groundHandWritten(spec: SurfaceSpec, input: Grounds): Finding[] {
  const declared = spec.handWrittenBase;
  if (declared === undefined) return [];
  const listed: ListedFile[] = declared.migrations.map((migration, index) => ({
    migration,
    at: { ...declared.location, pointer: `hand_written_base.migrations[${index}]` },
  }));
  const problems: Finding[] = [];
  const readable: { readonly file: ListedFile; readonly statements: readonly string[] }[] = [];
  for (const file of listed) {
    const generated = input.seen.get(file.migration) ?? input.needing.find((entry) => entry.migration === file.migration)?.origin;
    if (generated !== undefined) {
      problems.push(clashing(file, generated));
      continue;
    }
    input.seen.set(file.migration, 'surface_spec の hand_written_base');
    const text = input.read(file.migration);
    if (text === null) problems.push(absent(file, input.migrationsDir));
    // 最上位の文だけを数える(コメント・文字列リテラル・ドル引用の本体は読み飛ばす。`'--'` の文字列が後ろの文を飲まない)。
    else readable.push({ file, statements: statementsOf(foldIdentifiers(normalize(text))) });
  }
  // ファイルの指摘が 1 つでもあれば、和集合は見ない(同じ原因を、足りない作成の指摘が重ねて言わない)。
  if (problems.length > 0) return problems;
  const schema = input.exposedSchema;
  const union = { ...declared.location, pointer: 'hand_written_base.migrations' };
  const creations: Creation[] = readable.map(({ file, statements }) => ({
    file,
    schema: createsSchema(statements, schema),
    functions: input.baseFunctions.filter((name) => createsFunction(statements, schema, name)),
  }));
  if (!creations.some((entry) => entry.schema)) return [missingSchema(schema, union)];
  const present = new Set(creations.flatMap((entry) => entry.functions));
  return [
    ...input.baseFunctions.filter((name) => !present.has(name)).map((name) => missingFunction(schema, name, union)),
    ...creations.filter((entry) => !entry.schema && entry.functions.length === 0).map((entry) => idle(entry.file, schema)),
    ...earliestCreators(creations).flatMap((entry) => lateFindings(entry, schema, input.needing)),
  ];
}

/**
 * 連番の判定に数えるのは、作るものごとに**一覧のうち連番が一番早いファイル**だけである(同じ連番なら一覧の先のほう)。
 * 後のファイルが、先に作られたスキーマや関数を `create schema if not exists` / `create or replace function` で言い直しても、
 * 最初の作成ではないので順序を縛らない(言い直しは「作成の受け持ち」には数える)。
 *
 * @param creations 一覧のファイルごとの作成
 * @returns 各ファイルから、そのファイルが最初に作るものだけを残したもの
 */
function earliestCreators(creations: readonly Creation[]): readonly Creation[] {
  const byPosition = [...creations].sort((a, b) => sequenceOf(a.file.migration) - sequenceOf(b.file.migration));
  let schemaSeen = false;
  const functionsSeen = new Set<string>();
  return byPosition.map((entry) => {
    const owned = { ...entry, schema: entry.schema && !schemaSeen, functions: entry.functions.filter((name) => !functionsSeen.has(name)) };
    schemaSeen ||= entry.schema;
    for (const name of entry.functions) functionsSeen.add(name);
    return owned;
  });
}

/**
 * 引用符なしの識別子を小文字に畳む(引用符つきは中身をそのまま残す。PostgreSQL の規則)。
 *
 * @param code `normalize` 済みの本文
 */
function foldIdentifiers(code: string): string {
  return code.replace(/"(?:[^"]|"")*"|[^"]+/g, (part) => (part.startsWith('"') ? part : part.toLowerCase()));
}

/** 正規表現の特殊文字を無効にする。 */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * PostgreSQL の空白は space・タブ・改行・復帰・改ページ・垂直タブだけである(U+00A0・U+3000・U+FEFF などは識別子の文字や、文字として残る)。
 * JavaScript の空白(`\\s`・`trim()`)は使わず、読み手の空白の判断はここで 1 度だけ定義したものを通す。
 */
const SQL_SPACE = '[ \\t\\n\\r\\f\\v]';

/** 語と語の間(1 文字以上)・記号の前後(0 文字以上)・文の両端。 */
const GAP = `${SQL_SPACE}+`;
const OPT_GAP = `${SQL_SPACE}*`;
const SQL_SPACE_EDGES = new RegExp(`^${GAP}|${GAP}$`, 'g');

/** 引用符なしの識別子の続きの文字(PostgreSQL: 文字・数字・`_`・`$`・非 ASCII の文字)。名前の終わりは「次の文字がこれでない」ことである。 */
const IDENTIFIER_CONTINUE = '[\\w$\\u0080-\\uFFFF]';

/**
 * 識別子 1 つ(畳んだ本文に当てる。引用符なしは小文字の綴りで、**名前の全体**が一致すること(続きの文字があれば別の名前)、
 * 引用符つきは完全一致。大文字を含む名前は引用符つきでだけ書ける)。スキーマと関数の両方がこの 1 つを通る。
 */
function identifier(name: string): string {
  const escaped = escapeRegExp(name);
  return name === name.toLowerCase() ? `(?:"${escaped}"|${escaped}(?!${IDENTIFIER_CONTINUE}))` : `"${escaped}"`;
}

/**
 * 畳んだ本文を最上位の文に区切る(文の区切りは、文字列・ドル引用・コメント(`normalize` が潰した)と、引用符つき識別子の**外**の `;`)。
 *
 * @param code `normalize` し、識別子を畳んだ本文
 * @returns 文(前後の空白を除く。空の文は含めない)
 */
function statementsOf(code: string): readonly string[] {
  const statements: string[] = [];
  let current = '';
  let quoted = false;
  for (const char of code) {
    if (char === '"') quoted = !quoted;
    if (char === ';' && !quoted) {
      statements.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  statements.push(current);
  return statements.map((statement) => statement.replace(SQL_SPACE_EDGES, '')).filter((statement) => statement !== '');
}

/**
 * 最上位の文のどれかが、公開スキーマを作る(**文の先頭の語が** `create schema [if not exists] {スキーマ}`。大文字小文字・空白の揺れは問わず、
 * 名前は引用符つきなら完全一致・引用符なしなら小文字に畳んで比べる)か。`create schema authorization …`(名前を省く形)は読まない。
 *
 * @param statements 手書きの migration の最上位の文(`statementsOf`)
 * @param schema 外に出すスキーマの名前
 */
function createsSchema(statements: readonly string[], schema: string): boolean {
  const create = new RegExp(`^create${GAP}schema${GAP}(?:if${GAP}not${GAP}exists${GAP})?${identifier(schema)}`);
  return statements.some((statement) => create.test(statement));
}

/**
 * 最上位の文のどれかが、公開スキーマに関数を作る(**文の先頭の語が** `create [or replace] function {スキーマ}.{名前}(`)か。
 *
 * @param statements 手書きの migration の最上位の文(`statementsOf`)
 * @param schema 外に出すスキーマの名前
 * @param name 関数の名前
 */
function createsFunction(statements: readonly string[], schema: string, name: string): boolean {
  const create = new RegExp(`^create${GAP}(?:or${GAP}replace${GAP})?function${GAP}${identifier(schema)}${OPT_GAP}\\.${OPT_GAP}${identifier(name)}${OPT_GAP}\\(`);
  return statements.some((statement) => create.test(statement));
}
