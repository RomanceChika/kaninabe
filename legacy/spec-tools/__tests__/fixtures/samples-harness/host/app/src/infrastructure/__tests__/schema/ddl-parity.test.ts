/**
 * 期待 DDL（entity_spec + data_table）⇔ 実 DB（pg_catalog）の突合。
 *
 * 仕様: docs/specs/domain/{集約}/entity.md（列・型・NOT NULL・フィールド制約の正）
 *       docs/specs/backend/data/tables/{table}.md（既定値・非導出 CHECK の正）
 *       生成物: app/src/domain/generated/ddl-expectations.ts（閉世界の期待）
 *       生成 DDL: supabase/migrations/{14 桁}_ddl_{table}.sql（data_table の ddl_migration）
 *
 * `data-table-parity` が索引・外部キー・トリガ・関数・排他制約を見るのに対し、ここは
 * **表そのものの形**を見る —— 列（名前・型・NULL 可否・既定値・説明）・主キー・CHECK である。
 * この 5 種は束「DDL 生成」まで**どちらの向きにも突合が無かった**（列は strict な rowSchema の
 * row-parity が名前だけを閉じていたが、型・NOT NULL・既定値・`comment on` は無検査で、
 * 宣言に無い導出 CHECK が約 100 本あった）。
 *
 * 「仕様に書いたのに DB に無い」と「DB にあるのに仕様に無い」の**両方向**を落とす。
 *   - 列: 名前の集合が一致（閉世界）+ 一致した名前は 型・NOT NULL・既定値・**採番（identity）**・
 *     `comment on` も一致
 *   - 主キー: 列の並びが一致
 *   - CHECK: 名前の集合が一致（閉世界）+ **式の正が仕様にあるもの**は式も一致 +
 *     **`invariant` を宣言するものは `comment on constraint` に不変条件 ID が入っている**
 *     （「制約には由来を `comment on` で残す」は database-guards.md の MUST であり、
 *     手書きの執行点で実際に 2 件抜けていた）。
 *     式まで見るのは entity_spec から導出した CHECK（`{表}_{列}_max_length` / `_range` /
 *     `_enum` / `_state` / `_pattern`）と、data_table が `rule` を書いた CHECK である。
 *     `invariant` だけを宣言する CHECK は条件式の正が invariant_spec にあり、ガード DSL と
 *     SQL 断片で語彙が違うので実在までを見る（T5 / data-table-parity と同じ線引き）
 *   - 採番の器（`sequences`）: 宣言した名前が実在し、**独立したシーケンスの全数**が宣言の和集合と
 *     一致すること（**両方向**）。宣言した `start` は値も比べる（宣言していない
 *     性質は比べない）。列の既定値の式が `nextval('…')` で呼ぶ器であり、**無いと空の DB では
 *     表そのものが作れない**（束 ③-2 の実測。名指しと宣言の突合は docs 側の T13）。
 *     **母集合から「列に所有された器」を構造で外す** —— `generated always as identity` と
 *     `serial` の裏の器（`domain_events_id_seq` 等）は `pg_sequences` に現れるが、仕様が名前を
 *     宣言する対象ではない（列の宣言から DB が勝手に作る）。免除リスト（名前の列挙）ではなく
 *     `pg_depend` の所有関係（`deptype in ('i','a')`）で外すので、表や題材が増えても効く
 *   - RLS: 有効であること（無効だと書いたポリシーが効かない。D3）
 *
 * **ACL（表 × ロール × 権限）の閉世界は別の describe が持ち、母集合が広い。** 形の期待は
 * `ddl_migration` を宣言した表（= 形の正がある表）だけだが、**権限の正は全部の表にある**ので、
 * 期待は `acl-expectations.ts`（data_table の全数）から読む —— 形を導けない内部テーブルも、
 * 特権ロールから `truncate` できないことは宣言できる（束 C′。権限を出すのは系に 1 本の
 * `{14 桁}_grants.sql` であり、surface_spec の `grants_migration` がその書き出し先である）。
 * 見方は 2 つ:
 *   - 期待は全ロールぶんの権限の集合であり、権限を 1 つも持たないロールも空の配列で載って
 *     いる。実 DB は `relacl` を `aclexplode` で開いて読み（**所有者への付与だけを外す**）、
 *     集合が一致することを**両方向**で見る。宣言に無いロール（`PUBLIC` を含む）への付与も
 *     落とす。**権限は形と違って、間違っても読み書きが失敗しない** —— 失敗の代わりに
 *     「できてはいけないことができる」になるので、ここが無ければ全部緑のまま成立する。
 *     片方向（宣言した権限が在ること）でも足りない: Supabase は `postgres` が `public` に
 *     作る表に `Dxtm`（TRUNCATE / REFERENCES / TRIGGER / MAINTAIN）を既定で与えるので、
 *     明示 `grant` だけを書いた表では **4 つ余計に付いたまま**になる（2026-09-23 の実測。
 *     entity の 16 表すべてがそうだった）。権限の名前の一覧で `has_table_privilege` を
 *     回さないのも同じ理由で、一覧に無い権限（`MAINTAIN` は Postgres 17 で足された）が
 *     閉世界の外に落ちる
 *   - **列単位の権限は 1 つも無いこと**: `grant update (列) to …` は `pg_attribute.attacl` に
 *     入り、表の `relacl` には現れない —— 表単位の閉世界だけでは素通しする抜け道である
 *
 * **見ないもの（自白）**: 列の並び順（`attnum`。仕様の並びと DB の並びは列を足した歴史で
 * ずれるが、意味を持たない）/ 照合順序・ストレージ属性 / `comment on table`（表の説明は
 * 仕様の宣言ではなく散文であり、生成 DDL も出さない）/ 生成列（`generated always as ... stored`。
 * 宣言が無い）。**識別列（`generated always as identity`）は見る** —— 既定値でも `auto` でも
 * 書けない供給の機構であり、見ないと「宣言では採番、実 DB では NOT NULL の空欄」という
 * 食い違い（新しい DB で行が 1 件も入らない表）が素通りする。
 * 索引・外部キー・排他制約・トリガ・関数は `data-table-parity` の持ち場である。
 * **仕組みが自分で持つ表（`framework:` を宣言する jobs / domain_events）もこの突合に入る** ——
 * 列の正は entity_spec ではなく設計図（`legacy/spec-tools/lib/sql/framework-tables.ts`）であり、
 * `domain_events.entity` の値域だけがドメイン仕様の集約の全数から出る。**アプリ固有の内部
 * テーブル（`framework:` も `entity` も持たない内部テーブル）はこの突合の外にある** —— 列の正がどこにも無いので形を
 * 導けず、`ddl_migration` も宣言できない（T12）。それらの表が public にあること自体は
 * `data-table-parity` の閉世界が見る。
 *
 * pg_catalog は supabase-js（PostgREST）からは読めないため、ローカル Postgres に直接つないで
 * 読む（**本番 DB に突合のための恒久物を置かない** — data-table-parity と同じ選択）。
 */

import { Client } from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { aclExpectationsByTable, type ExpectedRoleAcl } from '@/domain/generated/acl-expectations';
import { ddlExpectationsByTable, type DdlExpectation } from '@/domain/generated/ddl-expectations';
import { specTypeName } from './pg-type-names';
import { aclRowsSql } from './acl-sql';

/** 形の突合の対象テーブル（期待表のキー = ddl_migration を宣言した表）。 */
const SPEC_TABLES = Object.keys(ddlExpectationsByTable).sort();

/**
 * ACL の突合の対象テーブル（**data_table の全数**）。
 *
 * 形の母集合より広い —— 列を導けない内部テーブルにも権限の正はあるからである。
 */
const ACL_TABLES = Object.keys(aclExpectationsByTable).sort();

/** 実 DB から読んだ表の形（1 回読んで全テストで使い回す）。 */
interface DbShape {
  readonly tables: readonly string[];
  readonly columns: readonly {
    table: string;
    name: string;
    type: string;
    notNull: boolean;
    default: string | null;
    identity: boolean;
    comment: string | null;
  }[];
  readonly primaryKeys: readonly { table: string; columns: readonly string[] }[];
  readonly checks: readonly { table: string; name: string; definition: string; comment: string | null }[];
  readonly rls: readonly { table: string; enabled: boolean }[];
  /**
   * 実 DB の ACL（`relacl` を `aclexplode` で開いた 1 行 = 表 × ロール × 権限）。
   *
   * **所有者への付与だけを外す**（`relacl` には必ず `{所有者}=arwdDxtm/{所有者}` が載る）。
   * それ以外は権限の名前で絞らずに全部読む — 名前の一覧を持つと、Postgres が足した新しい
   * 権限（17 の `MAINTAIN` がそれだった）が閉世界の外に落ちる。`PUBLIC` への付与は
   * ロール名 `PUBLIC` として載り、宣言に無いので「余分」で落ちる（`grant … to public` は
   * ロールを名指さずに anon / authenticated へ届く経路である）。
   */
  readonly acl: readonly { table: string; role: string; privilege: string }[];
  /** 列単位の権限を持つ列（`pg_attribute.attacl`。1 つでもあれば落とす）。 */
  readonly columnAcl: readonly { table: string; column: string; acl: string }[];
  /** `public` のシーケンスの全数（宣言の和集合と閉世界で突き合わせる）。 */
  readonly sequences: readonly { name: string; start: number }[];
}

/** 全テーブルの宣言を合わせた「あるべきシーケンス」の表（名前 → 宣言）。 */
function declaredSequences(): ReadonlyMap<string, DdlExpectation['sequences'][number]> {
  const byName = new Map<string, DdlExpectation['sequences'][number]>();
  for (const expectation of Object.values(ddlExpectationsByTable)) {
    for (const sequence of expectation.sequences) byName.set(sequence.name, sequence);
  }
  return byName;
}

/** ローカル Postgres から表の形を全部読む。 */
async function fetchShape(): Promise<DbShape> {
  const connectionString = process.env['SUPABASE_DB_URL'];
  if (connectionString === undefined || connectionString === '') {
    throw new Error('環境変数 SUPABASE_DB_URL が設定されていません（@kaninabe/runtime/testing/local/local-supabase.mts）。');
  }
  const client = new Client({ connectionString });
  await client.connect();
  try {
    const columns = await client.query<{
      table: string;
      name: string;
      type: string;
      notnull: boolean;
      default: string | null;
      identity: boolean;
      comment: string | null;
    }>(
      `select t.relname as "table", a.attname as "name",
              format_type(a.atttypid, a.atttypmod) as "type",
              a.attnotnull as "notnull",
              pg_get_expr(d.adbin, d.adrelid) as "default",
              a.attidentity <> '' as "identity",
              col_description(t.oid, a.attnum) as "comment"
         from pg_attribute a
         join pg_class t on t.oid = a.attrelid
         join pg_namespace n on n.oid = t.relnamespace
         left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
        where n.nspname = 'public' and t.relkind = 'r' and a.attnum > 0 and not a.attisdropped
        order by t.relname, a.attnum`,
    );
    const primaryKeys = await client.query<{ table: string; columns: string[] }>(
      `select t.relname as "table",
              (select array_agg(a.attname::text order by k.ord)
                 from unnest(c.conkey) with ordinality as k(attnum, ord)
                 join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum) as "columns"
         from pg_constraint c
         join pg_class t on t.oid = c.conrelid
         join pg_namespace n on n.oid = t.relnamespace
        where c.contype = 'p' and n.nspname = 'public'
        order by t.relname`,
    );
    const checks = await client.query<{
      table: string;
      name: string;
      definition: string;
      comment: string | null;
    }>(
      `select t.relname as "table", c.conname as "name", pg_get_constraintdef(c.oid) as "definition",
              obj_description(c.oid, 'pg_constraint') as "comment"
         from pg_constraint c
         join pg_class t on t.oid = c.conrelid
         join pg_namespace n on n.oid = t.relnamespace
        where c.contype = 'c' and n.nspname = 'public'
        order by t.relname, c.conname`,
    );
    const rls = await client.query<{ table: string; enabled: boolean }>(
      `select t.relname as "table", t.relrowsecurity as "enabled"
         from pg_class t
         join pg_namespace n on n.oid = t.relnamespace
        where n.nspname = 'public' and t.relkind = 'r'
        order by t.relname`,
    );
    // 列に所有された器（identity = deptype 'i' / serial = 'a'）は母集合から外す。
    // 免除リストではなく所有関係で外すので、新しい identity 列が増えても手を入れなくて済む。
    const sequences = await client.query<{ name: string; start: string }>(
      `select s.sequencename as "name", s.start_value as "start"
         from pg_sequences s
         join pg_class c on c.relname = s.sequencename
         join pg_namespace n on n.oid = c.relnamespace and n.nspname = s.schemaname
        where s.schemaname = 'public'
          and c.relkind = 'S'
          and not exists (
            select 1 from pg_depend d
             where d.objid = c.oid
               and d.classid = 'pg_class'::regclass
               and d.deptype in ('i', 'a')
          )
        order by s.sequencename`,
    );
    // ACL は `relacl` をそのまま開く（`has_table_privilege` を権限名の一覧で回さない）。
    // 一覧で回すと、その一覧に無い権限が閉世界の外に落ちる — 実測で `service_role` は
    // Supabase の既定権限として `TRUNCATE / REFERENCES / TRIGGER / MAINTAIN` を持っており、
    // `MAINTAIN` は Postgres 17 で足された新しい語だった。
    const acl = await client.query<{ table: string; role: string; privilege: string }>(
      aclRowsSql('public', 'r', 'table', 'c.relname = any($1::text[])'),
      [ACL_TABLES],
    );
    const columnAcl = await client.query<{ table: string; column: string; acl: string }>(
      `select c.relname as "table", a.attname as "column", a.attacl::text as "acl"
         from pg_attribute a
         join pg_class c on c.oid = a.attrelid
         join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
        where c.relkind = 'r' and c.relname = any($1::text[]) and a.attacl is not null
        order by 1, 2`,
      [ACL_TABLES],
    );
    return {
      tables: rls.rows.map((row) => row.table),
      columns: columns.rows.map((row) => ({
        table: row.table,
        name: row.name,
        type: specTypeName(row.type),
        notNull: row.notnull,
        default: row.default,
        identity: row.identity,
        comment: row.comment,
      })),
      primaryKeys: primaryKeys.rows.map((row) => ({ table: row.table, columns: row.columns })),
      checks: checks.rows,
      rls: rls.rows,
      acl: acl.rows,
      columnAcl: columnAcl.rows,
      // pg_sequences は 64bit なので文字列で返る。宣言は数値なので数に寄せて比べる。
      sequences: sequences.rows.map((row) => ({ name: row.name, start: Number(row.start) })),
    };
  } finally {
    await client.end();
  }
}

/** 空白を詰める（`pg_get_expr` / `pg_get_constraintdef` の改行・空白の入れ方に依存しないため）。 */
function squeeze(text: string): string {
  return text.replace(/\s+/g, '');
}

/** `pg_get_constraintdef` の `CHECK (…)` から中身を取り出す。 */
function checkBody(definition: string): string {
  const inner = /^CHECK\s*\(([\s\S]*)\)$/.exec(definition.trim());
  return squeeze(inner?.[1] ?? definition);
}

/** 2 つの名前の集合の過不足を、人が直せる文面にする。 */
function diffNames(kind: string, table: string, expected: readonly string[], actual: readonly string[]): string[] {
  return [
    ...expected
      .filter((name) => !actual.includes(name))
      .map(
        (name) =>
          `[不足] ${table}: ${kind} ${name} が DB にありません` +
          `（仕様が宣言しています。生成された supabase/migrations/*_ddl_${table}.sql を適用する）`,
      ),
    ...actual
      .filter((name) => !expected.includes(name))
      .map(
        (name) =>
          `[余分] ${table}: ${kind} ${name} は仕様にありません` +
          `（entity_spec / data_table に宣言してから再生成するか、手書きの migration で DB から消す）`,
      ),
  ];
}

/** 1 列分の食い違いを列挙する。 */
function diffColumn(
  table: string,
  expected: DdlExpectation['columns'][number],
  actual: DbShape['columns'][number],
): string[] {
  const problems: string[] = [];
  if (actual.type !== expected.type) {
    problems.push(
      `[相違] ${table}.${expected.name}: 型が仕様(${expected.type})と DB(${actual.type})で食い違います` +
        `（型を変えるのはデータに触る判断なので、生成 DDL は直さない。手書きの migration で直す）`,
    );
  }
  if (actual.notNull !== expected.notNull) {
    problems.push(
      `[相違] ${table}.${expected.name}: NOT NULL が仕様(${expected.notNull})と DB(${actual.notNull})で食い違います` +
        `（行で必ず値があるかは required / auto / state 型 / 列の既定値の宣言で決まる。` +
        `生成 DDL は既存の列に NOT NULL を付けないので、手書きの migration で直す）`,
    );
  }
  if (squeeze(actual.default ?? '') !== squeeze(expected.default ?? '')) {
    problems.push(
      `[相違] ${table}.${expected.name}: 既定値が仕様(${expected.default ?? '(なし)'})と ` +
        `DB(${actual.default ?? '(なし)'})で食い違います（宣言の表記は pg_get_expr の出力に合わせる）`,
    );
  }
  if (actual.identity !== expected.identity) {
    problems.push(
      `[相違] ${table}.${expected.name}: 採番（generated always as identity）が仕様(${expected.identity})と ` +
        `DB(${actual.identity})で食い違います（既定値でも auto でも書けない供給の機構なので、` +
        `食い違うと新しい DB でその列に値が入らない）`,
    );
  }
  if ((actual.comment ?? null) !== (expected.comment ?? null)) {
    problems.push(
      `[相違] ${table}.${expected.name}: comment on column が仕様(${expected.comment ?? '(なし)'})と ` +
        `DB(${actual.comment ?? '(なし)'})で食い違います（正は entity_spec の description）`,
    );
  }
  return problems;
}

/**
 * ACL の食い違いを列挙する（**両方向・全ロール**）。
 *
 * 期待は「表 × ロール → 権限の集合」の**全数**であり、権限を 1 つも持たないロールも
 * 空の配列で載っている。だから見方は 1 つで足りる —— 宣言と実 DB の集合が一致すること。
 * 片方向（宣言した権限が在ること）だけでは、`TRUNCATE` のような宣言に無い権限が静かに
 * 付いている状態を素通しする（実測: Supabase は `postgres` が作る表に `Dxtm` を既定で
 * 与えるので、明示 `grant` だけを書いた表では 4 つ余計に付いていた）。
 *
 * **宣言に無いロールへの付与も落とす** —— `PUBLIC` への `grant` はロールを名指さずに
 * ブラウザから届くロールへ届く経路であり、名前の一覧で回す読み方では見えない。
 */
function diffAcl(table: string, expected: readonly ExpectedRoleAcl[], db: DbShape): string[] {
  const problems: string[] = [];
  const held = new Map<string, string[]>();
  for (const row of db.acl.filter((entry) => entry.table === table)) {
    held.set(row.role, [...(held.get(row.role) ?? []), row.privilege]);
  }
  for (const entry of expected) {
    const allowed = entry.privileges.map((privilege) => privilege.toUpperCase());
    const actual = held.get(entry.role) ?? [];
    held.delete(entry.role);
    problems.push(
      ...allowed
        .filter((privilege) => !actual.includes(privilege))
        .map(
          (privilege) =>
            `[不足] ${table}: ${entry.role} に ${privilege} がありません（宣言が要求しています）`,
        ),
      ...actual
        .filter((privilege) => !allowed.includes(privilege))
        .map(
          (privilege) =>
            `[余分] ${table}: ${entry.role} に ${privilege} が付いています` +
            `（宣言に無い権限は「できてはいけないことができる」状態そのものである。` +
            `生成 DDL は特権ロールから revoke all してから与え直す）`,
        ),
    );
  }
  for (const [role, privileges] of held) {
    problems.push(
      `[余分] ${table}: 宣言に無いロール ${role} が権限 ${privileges.sort().join(' / ')} を持っています` +
        `（ACL の閉世界はロールごと見る。PUBLIC への付与はロールを名指さずに面へ届く）`,
    );
  }
  return problems;
}

/** 1 テーブル分の食い違いを列挙する。 */
function diffTable(table: string, expected: DdlExpectation, db: DbShape): string[] {
  if (!db.tables.includes(table)) {
    return [`[不足] テーブル ${table} が DB にありません（data_table が ddl_migration を宣言しています）`];
  }
  const problems: string[] = [];
  const dbColumns = db.columns.filter((column) => column.table === table);
  problems.push(
    ...diffNames('列', table, expected.columns.map((c) => c.name), dbColumns.map((c) => c.name)),
  );
  for (const column of expected.columns) {
    const actual = dbColumns.find((candidate) => candidate.name === column.name);
    if (actual !== undefined) problems.push(...diffColumn(table, column, actual));
  }

  const primaryKey = db.primaryKeys.find((key) => key.table === table)?.columns ?? [];
  if (primaryKey.join(', ') !== expected.primaryKey.join(', ')) {
    problems.push(
      `[相違] ${table}: 主キーが仕様(${expected.primaryKey.join(', ') || '(なし)'})と ` +
        `DB(${primaryKey.join(', ') || '(なし)'})で食い違います`,
    );
  }

  const dbChecks = db.checks.filter((check) => check.table === table);
  problems.push(
    ...diffNames('CHECK 制約', table, expected.checks.map((c) => c.name), dbChecks.map((c) => c.name)),
  );
  for (const check of expected.checks) {
    const actual = dbChecks.find((candidate) => candidate.name === check.name);
    if (actual === undefined) continue;
    if (check.expression !== null && checkBody(actual.definition) !== squeeze(check.expression)) {
      problems.push(
        `[相違] ${table}: CHECK ${check.name} の式が仕様(${check.expression})と ` +
          `DB(${actual.definition})で食い違います（生成 DDL を適用し直す）`,
      );
    }
    if (check.comment !== null && (actual.comment ?? null) !== check.comment) {
      problems.push(
        `[相違] ${table}: CHECK ${check.name} の comment on constraint が仕様(${check.comment})と ` +
          `DB(${actual.comment ?? '(なし)'})で食い違います` +
          `（制約には由来の不変条件 ID を残す。data_table の checks[].invariant が正）`,
      );
    }
  }

  if (db.rls.find((entry) => entry.table === table)?.enabled !== true) {
    problems.push(
      `[相違] ${table}: RLS が有効ではありません（無効だと書いたポリシーが効かず素通しになる。D3）`,
    );
  }
  return problems;
}

/**
 * 1 テーブル分の ACL の食い違い（表の実在・ロールごとの権限・列単位の権限）を列挙する。
 *
 * 形の突合と分けてあるのは**母集合が違う**からである（`ACL_TABLES` の docstring）。
 */
function aclProblems(table: string, db: DbShape): string[] {
  const expected = aclExpectationsByTable[table];
  if (expected === undefined) return [];
  if (!db.tables.includes(table)) {
    return [`[不足] テーブル ${table} が DB にありません（data_table が宣言しています）`];
  }
  return [
    ...diffAcl(table, expected, db),
    ...db.columnAcl
      .filter((entry) => entry.table === table)
      .map(
        (entry) =>
          `[余分] ${table}: 列 ${entry.column} に列単位の権限 ${entry.acl} が付いています` +
          `（権限は表単位でだけ宣言する。列単位の grant は表の ACL に現れず、閉世界の外に落ちる）`,
      ),
  ];
}

describe('表の ACL（grants_migration）⇔ 実 DB の突合', () => {
  // 注釈は付けない —— この閉世界の**母集合は表の集合そのもの**（`grants_migration` 1 本が
  // data_table の全数ぶんを出す）であり、形の正が無い表も入る。表ごとの `it` に割ると、
  // data_table の `test_cases` を持たない表（形を導けない内部テーブル）の注釈が要ることに
  // なってしまう。表ごとの形の突合の注釈は下の describe が持つ。
  it('全部の表の ACL が宣言どおりである（ロールごと・両方向の閉世界）', () => {
    const problems = ACL_TABLES.flatMap((table) => aclProblems(table, db));
    expect(
      problems,
      '権限が仕様とずれています。正は access_spec の reads と仕組みの 1 組で、' +
        `執行するのは生成された supabase/migrations/*_grants.sql です:\n${problems.join('\n')}`,
    ).toEqual([]);
  });

  // **反例**: 特権ロールの権限を 1 つ落とした期待を作ると、この突合が赤くなること。
  // 「見ている」ことを見る目であり、これが無いと ACL の比較を誰かが片方向に弱めても
  // 全部緑のままになる（権限は間違っても読み書きが失敗しないので、症状が出ない）。
  it('宣言に無い権限が付いている状態は突合で落ちる', () => {
    const table = ACL_TABLES[0];
    if (table === undefined) throw new Error('ACL の期待表が空です（generate を実行したか確認）');
    const expected = aclExpectationsByTable[table];
    if (expected === undefined) throw new Error(`ACL の期待表に ${table} がありません`);
    const mutated = expected.map((entry) =>
      entry.privileges.length === 0 ? entry : { ...entry, privileges: entry.privileges.slice(1) },
    );
    expect(diffAcl(table, mutated, db).filter((line) => line.startsWith('[余分]'))).not.toEqual([]);
  });
});

describe('採番の器（sequences）⇔ 実 DB の突合', () => {
  // 注釈は付けない —— この閉世界は**表をまたぐ**（採番の器は表の間で共有できる）ので、
  // どの data_table の test_cases にも属さない。表ごとの突合の注釈は上の describe が持つ。
  it('public のシーケンスの全数が宣言の和集合と一致する（閉世界）', () => {
    const declared = declaredSequences();
    const actual = db.sequences.map((sequence) => sequence.name);
    const problems = [
      ...[...declared.keys()]
        .filter((name) => !actual.includes(name))
        .map(
          (name) =>
            `[不足] シーケンス ${name} が DB にありません` +
            `（data_table の sequences が宣言しています。生成された *_ddl_*.sql を適用する）`,
        ),
      ...actual
        .filter((name) => !declared.has(name))
        .map(
          (name) =>
            `[余分] シーケンス ${name} は仕様にありません` +
            `（data_table の sequences に宣言してから再生成するか、手書きの migration で DB から消す）`,
        ),
      ...[...declared.values()].flatMap((sequence) => {
        const found = db.sequences.find((candidate) => candidate.name === sequence.name);
        if (found === undefined) return [];
        return [
          // 宣言していない性質（null）は比べない —— 既定のままであることは宣言ではない。
          ...(sequence.start !== null && found.start !== sequence.start
            ? [`[相違] シーケンス ${sequence.name}: start が仕様(${sequence.start})と DB(${found.start})で食い違います`]
            : []),
        ];
      }),
    ];
    expect(problems, `採番の器がずれています:\n${problems.join('\n')}`).toEqual([]);
  });
});

let db: DbShape;

beforeAll(async () => {
  db = await fetchShape();
});

describe('表の DDL（entity_spec + data_table）⇔ 実 DB の突合', () => {
  // **表ごとの `it` は手で並べない。** 並べるとこのファイルが**アプリの表名の一覧**になり、
  // 別題材の通し実行（`npm run samples:db` の 3 段目）は 1 本も実行できない —— 仕組みの側の突合が
  // 題材では 1 度も回らないということである。回すのは期待表のキー全部であり、注釈は
  // data_table の `test_cases` が持つ。ひな形（`tc-each`）が台帳のテスト名に当たって
  // 1 件ずつの注釈に展開される（legacy/spec-tools/lib/trace/expand-each.ts）。
  //
  // ループにしたことで「表ごとの `it` の書き忘れ」も原理的に起きない（母集合が期待表そのもの
  // なので、宣言を足せばその表はここで必ず実行される）。
  // tc-each {table} の列と制約が宣言どおりである
  for (const table of SPEC_TABLES) {
    it(`${table} の列と制約が宣言どおりである`, () => {
      expectDdlParity(table);
    });
  }

  // **反例**: 識別列の宣言を外した期待を作ると、この突合が赤くなること。
  // 「見ている」ことを見る目であり、これが無いと `identity` の比較を誰かが消しても全部緑のままになる
  // （束 ③-1 の独立レビュー。採番は既定値でも `auto` でも書けない唯一の供給の機構である）。
  it('識別列の宣言を外した期待は突合で落ちる', () => {
    const expected = ddlExpectationsByTable['domain_events'];
    if (expected === undefined) throw new Error('期待表に domain_events がありません（generate を実行したか確認）');
    const mutated: DdlExpectation = {
      ...expected,
      columns: expected.columns.map((column) =>
        column.name === 'id' ? { ...column, identity: false } : column,
      ),
    };
    expect(diffTable('domain_events', mutated, db)).toEqual([
      '[相違] domain_events.id: 採番（generated always as identity）が仕様(false)と ' +
        'DB(true)で食い違います（既定値でも auto でも書けない供給の機構なので、' +
        '食い違うと新しい DB でその列に値が入らない）',
    ]);
  });
});

/**
 * 1 テーブル分の突合を実行して、食い違いを全部並べて落とす。
 *
 * 呼ぶのは期待表のキーを回すループだけである（表を名指す呼び出しはこのファイルに無い）。
 */
function expectDdlParity(table: string): void {
  const expected = ddlExpectationsByTable[table];
  if (expected === undefined) throw new Error(`期待表に ${table} がありません（generate を実行したか確認）`);
  const problems = diffTable(table, expected, db);
  expect(
    problems,
    `表の形が仕様とずれています。正は docs/specs/domain/*/entity.md と ` +
      `docs/specs/backend/data/tables/${table}.md です:\n${problems.join('\n')}`,
  ).toEqual([]);
}
