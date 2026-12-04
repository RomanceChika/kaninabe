/**
 * 期待スキーマ表(data_table)⇔ 実 DB(pg_catalog)の突合。
 *
 * 仕様: docs/specs/backend/data/tables/{table}.md(DB 固有の実装判断の正)
 *       生成物: app/src/domain/generated/data-table-expectations.ts(閉世界の期待)
 *       方式の正: docs/rules/architecture/specification/backend/ARCH-SP-BE-0001-backend-spec-structure.md §テーブル仕様
 *
 * 「仕様に書いたのに DB に無い」と「DB にあるのに仕様に無い」の**両方向**を落とす
 * (policy-parity と同じ流儀)。見る範囲:
 *   - テーブル: public スキーマの全テーブル ⇔ 期待表のキー(閉世界)
 *   - インデックス: 表ごとに名前の集合が一致 + 一致した名前は 列・一意・部分 も一致(主キーの裏は除外)
 *   - 排他制約: 表ごとに名前の集合が一致(`pg_constraint.contype = 'x'`)。**双方向**であり、
 *     排他制約を普通の一意索引へ書き換えると「排他制約が不足・インデックスが余分」の 2 件で落ちる。
 *     一致した名前は `pg_get_constraintdef` の定義文と **鍵・期間・部分制約** まで一致
 *     (インデックスの列比較と同じ粒度。制約名を維持したまま `with =` の列を入れ替える /
 *     期間の端を半開でなくする、を止める)。述語の式そのものは比べない(T5 と同じ線引き)
 *   - 外部キー: 表ごとに (列, 参照先, on delete) の集合が一致(制約名は自動命名なので見ない)
 *   - トリガ: 表ごとに (名前, 関数) の集合が一致 + 一致した名前は **コミット時評価(`deferred`)** と
 *     **発火の細部(`fires`)** も一致(前者は `pg_trigger.tgdeferrable` かつ `tginitdeferred`、
 *     後者は `pg_trigger.tgtype` を いつ(before / after)・何で(insert / update / delete /
 *     truncate)・何ごとに(行 / 文)に割って宣言と両方向で比べる)。`fires` が宣言のみだった
 *     ころは、「INSERT も見る」と書いたトリガが UPDATE しか見ていなくても全部緑だった。
 *     列の名指し(`of …`)までは比べない — そこは `tgattr` を読む別の判断である。
 *     **効いていること**も見る(点検 20 回目 C20-7): `tgenabled` は `O`(普段どおり発火)だけを許し(`alter table … disable trigger` の
 *     戻し忘れ・`replica` / `always` への切り替えを止める)、`when (…)` の条件(`tgqual`)は宣言の `fires` の `when (…)` と比べる(宣言に無い条件で発火を絞ったトリガは赤)
 *     **宣言した不変条件の前提・条件**(`triggers[].invariant` の `formal`)も本文(`prosrc`)と `when (…)` に語の水準で照らす(点検 20 回目の後の
 *     P3。宣言の前提を本文が落とす・本文が宣言に無い条件を課す、を止める。手書きの本文は実在までしか見ていなかった。trigger-liveness.ts の diffConditions)
 *   - 関数: public + api スキーマの全関数 ⇔ 全表の帰属宣言の和集合(閉世界。拡張所有の関数は除外)。
 *     kind: rpc は api、trigger / helper は public に置くことも見る(API スキーマ方式・手順 A で
 *     `alter function ... set schema api` により rpc だけ移設済み)。
 *     trigger は返り値が trigger であることと、**誰の権限で走るか**（`prosecdef`）も見る。
 *     **本文が生成物のトリガ関数は本文まで**(生成した `prosrc` の md5 ⇔ 実 DB の `md5(prosrc)`)——
 *     手書きと宣言された関数(`functions[].handwritten`)は期待が md5 を持たないので実在まで。
 *     **`functions[].lookup` を宣言した関数は、本文(`pg_proc.prosrc`)にその列名が全部現れること**
 *     (索引の要求の根拠になる宣言なので、宣言だけ書いて本文が引かない、を止める。列の並びが
 *     `indexes:` に宣言されていることは verify の T2 が見る)
 *   - CHECK: 宣言した非導出 CHECK が実在すること(**片方向**。entity_spec 由来の CHECK は宣言に
 *     現れないため、DB 側の全数との突合はできない — 導出分の検査は row-parity と挙動テストが持つ)
 *   - 列の既定値(`defaults`): 宣言した列に既定値が実在し、式が一致すること(**ほぼ片方向**。
 *     entity_spec からの導出で入る既定値 —— `id` の `gen_random_uuid()` / `state` の初期状態 ——
 *     は宣言に現れないので、DB 側の全数とは比べない)。式の比較は空白を詰めた文字列一致であり、
 *     宣言の表記は `pg_get_expr` の出力に合わせる(entity_spec が `supplied_by: db` を宣言した
 *     欄の機構がここで固定される。V17 と対になる)。**逆向きは「作成 RPC が `p_values` から
 *     入れる列」(`rpc-expectations.ts` の `valueColumns`)にだけ掛かる** —— その列に DB の
 *     既定値があるのに宣言が無いと、生成本文から `coalesce` が落ちて NULL が入る(束 ⑳-2)
 *
 * 列・型・NOT NULL はここでは見ない。その正は entity_spec であり、strict な rowSchema の
 * row-parity が閉世界で守っている。
 *
 * **表ごとの突合は期待表のキー全部に掛かる。** 表ごとの `it` は**手で並べない** ——
 * 並べるとこのファイルがアプリの表名の一覧になり、別題材の通し実行(`npm run samples:db` の
 * 3 段目)が 1 本も実行できなくなる。回すのは期待表のキーそのものであり、注釈は data_table の
 * `test_cases` が持つ(ひな形 `tc-each` が台帳のテスト名に当たって 1 件ずつに展開される)。
 * 仕様側では verify の T3 が「表ごとの突合テストの宣言」を必須にしており、両側から漏れを塞ぐ。
 *
 * pg_catalog は supabase-js(PostgREST)からは読めないため、ローカル Postgres に直接つないで
 * 読む(**本番 DB に突合のための恒久物を置かない** — policy-parity と同じ選択)。
 */

import { Client } from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { apiHelpers, apiViews } from '@/domain/generated/api-expectations';
import {
  dataTableExpectationsByTable,
  dataTableInvariantTestCaseIds,
  invariantEdgeGaps,
  type DataTableExpectation,
} from '@/domain/generated/data-table-expectations';
import { rpcExpectationsByName } from '@/domain/generated/rpc-expectations';
import { lookupColumnsMissingFromBody } from './lookup-columns';
import { diffConditions, diffLiveness, whenClause } from './trigger-liveness';
import { INVARIANT_EDGE_ACCEPTS, edgeGapProblems } from './invariant-edge-accepts';
import { specArgTypes } from './pg-type-names';
import { exclusionPredicate, whereProblems } from './where-parity';

/** 突合の対象テーブル(期待表のキー = data_table を持つテーブル)。 */
const SPEC_TABLES = Object.keys(dataTableExpectationsByTable).sort();

/**
 * `api` スキーマの関数のうち、data_table の帰属宣言(functions)ではなく API スキーマ方式
 * そのものが生成するもの(ヘルパ + マスク述語)の名前の閉世界。ハードコードした名前パターン
 * (`actor_id` / `is_end_user` / `can_see_%`)ではなく `api-expectations.ts`(apiHelpers・
 * apiViews[].masked)から動的に組み立てる — 二重の正(SQL の文字列リテラルと TS 定数)を
 * 作らないため(builder-report-api-a.md §6-3 で指摘された穴の解消)。
 */
const API_GENERATED_FUNCTION_NAMES: readonly string[] = [
  ...apiHelpers,
  ...Object.entries(apiViews).flatMap(([table, expectation]) =>
    expectation.masked.map((masked) => `can_see_${table}_${masked.column}`),
  ),
];

/** pg_constraint.confdeltype → 宣言の語彙。 */
const ON_DELETE: Readonly<Record<string, string>> = {
  a: 'no_action',
  c: 'cascade',
  r: 'restrict',
  n: 'set_null',
  d: 'set_default',
};

/** 実 DB から読んだスキーマの実体(1 回読んで全テストで使い回す)。 */
interface DbSchema {
  readonly tables: readonly string[];
  readonly indexes: readonly { table: string; name: string; unique: boolean; partial: boolean; predicate: string | null; columns: readonly string[] }[];
  readonly foreignKeys: readonly { table: string; columns: string; references: string; onDelete: string }[];
  readonly triggers: readonly {
    table: string;
    name: string;
    functionName: string;
    /** `deferrable initially deferred` な制約トリガか（コミット時評価）。 */
    deferred: boolean;
    /** いつ実行するか（`before` / `after`。ビューの `instead of` はこの仕組みでは作らない）。 */
    timing: string;
    /** 何で実行するか（宣言と同じ insert / update / delete / truncate の順）。 */
    events: readonly string[];
    /** 何ごとに実行するか（`row` / `statement`）。 */
    level: string;
    /** 更新の列の名指し（`tgattr`。名指さない更新は空）。 */
    columns: readonly string[];
    /** 発火の状態（`tgenabled`。`O` = 普段どおり・`D` = 無効・`R` = replica だけ・`A` = いつも）。 */
    enabled: string;
    /** `when (…)` の条件（`pg_get_triggerdef` の WHEN 句。条件が無ければ null）。 */
    condition: string | null;
  }[];
  readonly functions: readonly {
    schema: string;
    name: string;
    args: string;
    securityDefiner: boolean;
    returns: string;
    /** 本文(`prosrc`)の md5。本文が生成物のトリガ関数だけが突合の対象である。 */
    bodyMd5: string;
    /** 本文(`prosrc`)。`functions[].lookup` の列が現れることを見る。 */
    body: string;
  }[];
  readonly checks: readonly { table: string; name: string }[];
  /** 排他制約（`exclude using gist`。pg_constraint.contype = 'x'）と、その定義文。 */
  readonly exclusions: readonly { table: string; name: string; definition: string }[];
  /** 列の既定値(`pg_attrdef` を `pg_get_expr` で展開したもの)。 */
  readonly defaults: readonly { table: string; column: string; expression: string }[];
}

/** ローカル Postgres から突合に要る実体を全部読む。 */
async function fetchSchema(): Promise<DbSchema> {
  const connectionString = process.env['SUPABASE_DB_URL'];
  if (connectionString === undefined || connectionString === '') {
    throw new Error('環境変数 SUPABASE_DB_URL が設定されていません（@kaninabe/runtime/testing/local/local-supabase.mts）。');
  }
  const client = new Client({ connectionString });
  await client.connect();
  try {
    const tables = await client.query<{ tablename: string }>(
      `select tablename from pg_tables where schemaname = 'public' order by tablename`,
    );
    const indexes = await client.query<{
      table: string;
      name: string;
      unique: boolean;
      partial: boolean;
      predicate: string | null;
      columns: string[];
    }>(
      `select t.relname as "table", i.relname as "name", ix.indisunique as "unique",
              ix.indpred is not null as "partial",
              pg_get_expr(ix.indpred, ix.indrelid) as "predicate",
              coalesce(array_agg(a.attname::text order by k.ord) filter (where a.attname is not null), '{}') as "columns"
         from pg_index ix
         join pg_class i on i.oid = ix.indexrelid
         join pg_class t on t.oid = ix.indrelid
         join pg_namespace n on n.oid = t.relnamespace
         left join lateral unnest(ix.indkey) with ordinality as k(attnum, ord) on true
         left join pg_attribute a on a.attrelid = t.oid and a.attnum = k.attnum
        where n.nspname = 'public' and not ix.indisprimary
          -- **制約の裏の索引は索引の宣言ではない。** 主キーだけでなく排他制約も裏に索引を作る
          -- ので、除かないと「exclusions で宣言した制約」が「宣言に無い索引」として余分に出る
          -- （排他制約を 1 つも持たない題材では見えない穴。fixture rooms で実測）。
          and not exists (select 1 from pg_constraint c where c.conindid = i.oid)
        group by t.relname, i.relname, ix.indisunique, ix.indpred, ix.indrelid
        order by t.relname, i.relname`,
    );
    const foreignKeys = await client.query<{
      table: string;
      columns: string;
      references: string;
      ondelete: string;
    }>(
      `select t.relname as "table",
              (select string_agg(a.attname, ',' order by k.ord)
                 from unnest(c.conkey) with ordinality as k(attnum, ord)
                 join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum) as "columns",
              case when rn.nspname = 'public' then rt.relname else rn.nspname || '.' || rt.relname end as "references",
              c.confdeltype as "ondelete"
         from pg_constraint c
         join pg_class t on t.oid = c.conrelid
         join pg_namespace n on n.oid = t.relnamespace
         join pg_class rt on rt.oid = c.confrelid
         join pg_namespace rn on rn.oid = rt.relnamespace
        where c.contype = 'f' and n.nspname = 'public'
        order by t.relname`,
    );
    // 制約トリガの遅延（`deferrable initially deferred`）まで読む。複数の手順にまたがって満たす
    // 不変条件は「コミット時に評価される」ことが執行の前提であり、普通のトリガに書き換わると
    // 保存点の内側の途中状態が弾かれるようになる（ARCH-SP-BE-0001 §コミット時に評価する不変条件）。
    // 発火の細部（`tgtype`）はここで割る。ビット割りは Postgres の定義（catalog/pg_trigger.h:
    // 行 = 1 / BEFORE = 2 / INSERT = 4 / DELETE = 8 / UPDATE = 16 / TRUNCATE = 32 /
    // INSTEAD OF = 64）であってこの仕組みの判断ではないので、**読む場所に 1 つだけ**置く
    // （宣言の側を割るのは legacy/spec-tools/lib/model/trigger-fires.ts であり、写しを 2 つ持たない）。
    const triggers = await client.query<{
      table: string;
      name: string;
      functionname: string;
      deferred: boolean;
      timing: string;
      events: string[];
      level: string;
      columns: string[];
      enabled: string;
      condition: string | null;
    }>(
      `select t.relname as "table", tg.tgname as "name", p.proname as "functionname",
              (tg.tgdeferrable and tg.tginitdeferred) as "deferred",
              case when (tg.tgtype & 2) <> 0 then 'before'
                   when (tg.tgtype & 64) <> 0 then 'instead of'
                   else 'after' end as "timing",
              array_remove(array[
                case when (tg.tgtype & 4) <> 0 then 'insert' end,
                case when (tg.tgtype & 16) <> 0 then 'update' end,
                case when (tg.tgtype & 8) <> 0 then 'delete' end,
                case when (tg.tgtype & 32) <> 0 then 'truncate' end
              ], null) as "events",
              case when (tg.tgtype & 1) <> 0 then 'row' else 'statement' end as "level",
              -- 更新の列の名指し(update of …)。名指さない更新は空。
              array(select a.attname::text from unnest(tg.tgattr::int2[]) as k(attnum)
                      join pg_attribute a on a.attrelid = tg.tgrelid and a.attnum = k.attnum
                     order by a.attname) as "columns",
              tg.tgenabled::text as "enabled",
              -- 発火の条件(when (…))。tgqual は内部表現なので、定義文を持ち帰って WHEN 句を読む(trigger-liveness.ts)。
              case when tg.tgqual is null then null else pg_get_triggerdef(tg.oid) end as "condition"
         from pg_trigger tg
         join pg_class t on t.oid = tg.tgrelid
         join pg_namespace n on n.oid = t.relnamespace
         join pg_proc p on p.oid = tg.tgfoid
        where n.nspname = 'public' and not tg.tgisinternal
        order by t.relname, tg.tgname`,
    );
    // 関数は public と api の両方を見る。`kind: 'rpc'` は API スキーマ方式(手順 A)で
    // `alter function ... set schema api` により api へ移設済みのため、public だけを見ると
    // 全 RPC が「不足」として赤くなる。トリガ関数・ヘルパ(RLS 補助関数)は public に
    // 残るので、schema を持ち帰って期待の帰属(kind ごとの置き場)まで突き合わせる。
    //
    // api スキーマの生成物由来の関数(ヘルパ + マスク述語。API_GENERATED_FUNCTION_NAMES)は
    // ここでは除外する。これらは data_table の functions(テーブルへの帰属宣言)ではなく、
    // API スキーマ方式そのものが生成するマスク機構(entity_spec + access_spec 由来)であり、
    // 閉世界の正は api-expectations.ts(api-parity.test.ts が突き合わせる)側にある
    // (data_table には帰属先が無いので、ここに含めると必ず「余分」になる)。
    const functions = await client.query<{
      schema: string;
      name: string;
      args: string;
      securitydefiner: boolean;
      returns: string;
      bodymd5: string;
      body: string;
    }>(
      `select n.nspname as "schema", p.proname as "name", oidvectortypes(p.proargtypes) as "args",
              p.prosecdef as "securitydefiner", pg_get_function_result(p.oid) as "returns",
              md5(p.prosrc) as "bodymd5", p.prosrc as "body"
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public', 'api') and p.prokind = 'f'
          and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
          and not (n.nspname = 'api' and p.proname = any($1::text[]))
        order by n.nspname, p.proname`,
      [API_GENERATED_FUNCTION_NAMES],
    );
    const defaults = await client.query<{ table: string; column: string; expression: string }>(
      `select t.relname as "table", a.attname as "column",
              pg_get_expr(d.adbin, d.adrelid) as "expression"
         from pg_attrdef d
         join pg_class t on t.oid = d.adrelid
         join pg_namespace n on n.oid = t.relnamespace
         join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
        where n.nspname = 'public'
        order by t.relname, a.attname`,
    );
    // 排他制約は「鍵が一致する行どうしで期間が重ならない」の執行点であり、一意索引とは別物である
    // （普通の一意索引に書き換えると意味が静かに変わる）。名前の集合を**双方向**で閉じたうえ、
    // 一致した名前は定義文（pg_get_constraintdef）と鍵・期間・部分制約まで突き合わせる。
    const exclusions = await client.query<{ table: string; name: string; definition: string }>(
      `select t.relname as "table", c.conname as "name", pg_get_constraintdef(c.oid) as "definition"
         from pg_constraint c
         join pg_class t on t.oid = c.conrelid
         join pg_namespace n on n.oid = t.relnamespace
        where c.contype = 'x' and n.nspname = 'public'
        order by t.relname, c.conname`,
    );
    const checks = await client.query<{ table: string; name: string }>(
      `select t.relname as "table", c.conname as "name"
         from pg_constraint c
         join pg_class t on t.oid = c.conrelid
         join pg_namespace n on n.oid = t.relnamespace
        where c.contype = 'c' and n.nspname = 'public'
        order by t.relname, c.conname`,
    );
    return {
      tables: tables.rows.map((row) => row.tablename),
      indexes: indexes.rows,
      foreignKeys: foreignKeys.rows.map((row) => ({
        table: row.table,
        columns: row.columns,
        references: row.references,
        onDelete: ON_DELETE[row.ondelete] ?? row.ondelete,
      })),
      triggers: triggers.rows.map((row) => ({
        table: row.table,
        name: row.name,
        functionName: row.functionname,
        deferred: row.deferred,
        timing: row.timing,
        events: row.events,
        level: row.level,
        columns: row.columns,
        enabled: row.enabled,
        condition: row.condition === null ? null : (whenClause(row.condition) ?? row.condition),
      })),
      functions: functions.rows.map((row) => ({
        schema: row.schema,
        name: row.name,
        args: row.args,
        securityDefiner: row.securitydefiner,
        returns: row.returns,
        bodyMd5: row.bodymd5,
        body: row.body,
      })),
      checks: checks.rows,
      exclusions: exclusions.rows,
      defaults: defaults.rows,
    };
  } finally {
    await client.end();
  }
}

/** 2 つの文字列集合の過不足を、人が直せる文面にする。 */
function diffSets(
  kind: string,
  table: string,
  expected: readonly string[],
  actual: readonly string[],
): string[] {
  return [
    ...expected
      .filter((name) => !actual.includes(name))
      .map((name) => `[不足] ${table}: ${kind} ${name} が DB にありません（data_table が宣言しています。migration を足すか宣言を直す）`),
    ...actual
      .filter((name) => !expected.includes(name))
      .map((name) => `[余分] ${table}: ${kind} ${name} は仕様にありません（docs/specs/backend/data/tables/${table}.md に宣言してから再生成するか、DB から消す）`),
  ];
}

/**
 * 排他制約 1 本の定義文（`pg_get_constraintdef`）を宣言と突き合わせる。
 *
 * 見るのは 3 つ。①鍵の列が `WITH =` で並んでいること ②期間が「開始列・終了列・半開区間」の
 * `WITH &&` で載っていること ③部分制約であるかどうか。述語の式そのものは比べない（宣言は
 * ガード DSL と SQL 断片で語彙が違う。T5 と同じ線引き）。
 *
 * @param table - 対象テーブル
 * @param declared - 期待表の宣言
 * @param definition - `pg_get_constraintdef` が返した定義文
 * @returns 食い違いの文面（無ければ空）
 */
function diffExclusionDef(
  table: string,
  declared: { name: string; keys: readonly string[]; range: readonly string[]; partial: boolean; where: string | null },
  definition: string,
): string[] {
  const problems: string[] = [];
  const normalized = definition.replace(/\s+/g, ' ');
  for (const key of declared.keys) {
    if (new RegExp(`\\b${key}\\b\\s+WITH\\s+=`, 'i').test(normalized)) continue;
    problems.push(
      `[相違] ${table}: 排他制約 ${declared.name} の鍵 ${key} が "WITH =" で載っていません（定義: ${normalized}）`,
    );
  }
  const [start = '', end = ''] = declared.range;
  // 端の扱いは半開区間 `[start, end)` に固定されている（宣言では選べない。ARCH-SP-BE-0001）。
  const rangePattern = new RegExp(`\\(\\s*${start}\\s*,\\s*${end}\\s*,\\s*'\\[\\)'[^)]*\\)\\s+WITH\\s+&&`, 'i');
  if (!rangePattern.test(normalized)) {
    problems.push(
      `[相違] ${table}: 排他制約 ${declared.name} の期間が ( ${start}, ${end}, '[)' ) WITH && の形ではありません` +
        `（半開区間は宣言では選べない。定義: ${normalized}）`,
    );
  }
  const partial = /\bWHERE\b/i.test(normalized);
  if (partial !== declared.partial) {
    problems.push(
      `[相違] ${table}: 排他制約 ${declared.name} の部分制約有無が宣言(${declared.partial})と DB(${partial})で食い違います`,
    );
  }
  return problems;
}

/** 1 テーブル分の宣言と実 DB の食い違いを列挙する。 */
function diffTable(table: string, expected: DataTableExpectation, db: DbSchema): string[] {
  const problems: string[] = [];
  if (!db.tables.includes(table)) {
    return [`[不足] テーブル ${table} が DB にありません（data_table が宣言しています）`];
  }

  const dbIndexes = db.indexes.filter((index) => index.table === table);
  problems.push(
    ...diffSets('インデックス', table, expected.indexes.map((i) => i.name), dbIndexes.map((i) => i.name)),
  );
  for (const declared of expected.indexes) {
    const actual = dbIndexes.find((index) => index.name === declared.name);
    if (actual === undefined) continue;
    if (actual.unique !== declared.unique)
      problems.push(`[相違] ${table}: インデックス ${declared.name} の unique が宣言(${declared.unique})と DB(${actual.unique})で食い違います`);
    if (actual.partial !== declared.partial)
      problems.push(`[相違] ${table}: インデックス ${declared.name} の部分インデックス有無が宣言(${declared.partial})と DB(${actual.partial})で食い違います`);
    problems.push(...whereProblems(`${table}: インデックス ${declared.name}`, declared.where, actual.predicate));
    if (actual.columns.join(',') !== declared.columns.join(','))
      problems.push(`[相違] ${table}: インデックス ${declared.name} の列が宣言(${declared.columns.join(', ')})と DB(${actual.columns.join(', ')})で食い違います`);
  }

  // 排他制約は名前の集合を双方向で（宣言に無い排他制約が DB にあるのも落とす）。一致した名前は
  // 定義文（pg_get_constraintdef）と鍵・期間・部分制約まで突き合わせる ——「端は半開に固定」も
  // 「この鍵ごとに重ならない」も、名前の集合だけでは実 DB に対して誰も検査していないことになる。
  const dbExclusions = db.exclusions.filter((exclusion) => exclusion.table === table);
  problems.push(
    ...diffSets('排他制約', table, expected.exclusions.map((e) => e.name), dbExclusions.map((e) => e.name)),
  );
  for (const declared of expected.exclusions) {
    const actual = dbExclusions.find((exclusion) => exclusion.name === declared.name);
    if (actual === undefined) continue;
    problems.push(...diffExclusionDef(table, declared, actual.definition));
    problems.push(...whereProblems(`${table}: 排他制約 ${declared.name}`, declared.where, exclusionPredicate(actual.definition)));
  }

  const fkKey = (columns: string, references: string, onDelete: string): string =>
    `${columns} -> ${references} (on delete ${onDelete})`;
  problems.push(
    ...diffSets(
      '外部キー',
      table,
      expected.foreignKeys.map((fk) => fkKey(fk.column, fk.references, fk.onDelete)),
      db.foreignKeys.filter((fk) => fk.table === table).map((fk) => fkKey(fk.columns, fk.references, fk.onDelete)),
    ),
  );

  const triggerKey = (trigger: { name: string; functionName: string }): string =>
    `${trigger.name}（関数 ${trigger.functionName}）`;
  const dbTriggers = db.triggers.filter((trigger) => trigger.table === table);
  problems.push(...diffSets('トリガ', table, expected.triggers.map(triggerKey), dbTriggers.map(triggerKey)));
  for (const declared of expected.triggers) {
    const actual = dbTriggers.find((trigger) => trigger.name === declared.name);
    if (actual === undefined) continue;
    if (actual.deferred !== declared.deferred)
      problems.push(
        `[相違] ${table}: トリガ ${declared.name} のコミット時評価が宣言(deferred: ${declared.deferred})と` +
          `DB(${actual.deferred})で食い違います` +
          `（宣言が true なら "create constraint trigger ... deferrable initially deferred" で作る）`,
      );
    problems.push(...diffFires(table, declared, actual));
    problems.push(...diffLiveness(table, declared.name, actual, declared.fires?.condition ?? null));
    // 宣言した不変条件の前提・条件と、本文と when (…) が見ている条件(点検 20 回目の後の P3。手書きの本文は実在までしか見ていなかった)。
    const body = db.functions.find((fn) => fn.schema === 'public' && fn.name === declared.functionName)?.body ?? null;
    problems.push(...diffConditions(table, declared.name, declared.conditions, body, actual.condition));
  }

  // 列の既定値。宣言 → DB は全宣言に、DB → 宣言は「作成 RPC が p_values から入れる列」に掛ける。
  const dbDefaults = db.defaults.filter((entry) => entry.table === table);
  problems.push(...undeclaredDefaults(table, expected, dbDefaults));
  for (const [column, expression] of Object.entries(expected.defaults)) {
    const actual = dbDefaults.find((entry) => entry.column === column);
    if (actual === undefined) {
      problems.push(
        `[不足] ${table}: 列 ${column} に既定値がありません（data_table の defaults が宣言しています。` +
          `entity_spec が supplied_by: db を宣言した欄の機構なので、migration で "alter column ${column} set default …" を足す）`,
      );
      continue;
    }
    if (squeeze(actual.expression) !== squeeze(expression))
      problems.push(
        `[相違] ${table}: 列 ${column} の既定値が宣言(${expression})と DB(${actual.expression})で食い違います` +
          `（宣言の表記は pg_get_expr の出力に合わせる）`,
      );
  }

  // CHECK は片方向（宣言した非導出 CHECK の実在だけ。導出分は宣言に現れない）。
  const dbChecks = db.checks.filter((check) => check.table === table).map((check) => check.name);
  problems.push(
    ...expected.checks
      .filter((name) => !dbChecks.includes(name))
      .map((name) => `[不足] ${table}: CHECK 制約 ${name} が DB にありません（data_table が宣言しています）`),
  );
  return problems;
}

/**
 * 1 本のトリガの**発火の細部**（`fires`）を実 DB と突き合わせる。
 *
 * 見るのは 3 つ —— いつ（before / after）・何で（insert / update / delete / truncate）・
 * 何ごとに（行 / 文）と、更新の列の名指し（`of …` ⇔ `tgattr`。点検 19 回目の後の反例: 記録のトリガが名前の更新で発火しなかった）。
 *
 * **宣言が無ければ何も見ない。** 見ないのは「宣言が無い」ときだけであり、宣言があるのに
 * 読めなかったとき（`timing: null` / `events: []`）は黙って通さずに落とす —— そこを通すと、
 * 綴りを間違えた `fires` が静かに突合の外へ出る。
 *
 * @param table - 対象テーブル
 * @param declared - 期待表のトリガの宣言
 * @param actual - 実 DB のトリガ（`tgtype` を割ったもの）
 * @returns 食い違いの文面（無ければ空）
 */
function diffFires(
  table: string,
  declared: DataTableExpectation['triggers'][number],
  actual: DbSchema['triggers'][number],
): string[] {
  const fires = declared.fires;
  if (fires === null) return [];
  const where = `${table}: トリガ ${declared.name} の発火`;
  if (fires.timing === null || fires.events.length === 0) {
    return [
      `[相違] ${where}の宣言 "${fires.declared}" が読めません` +
        `（"{before|after} {insert|update|delete|truncate}[ or …] [of {列}]" の形で書く。` +
        `実 DB は ${actual.timing} ${actual.events.join(' or ')}（${actual.level}）である）`,
    ];
  }
  const problems: string[] = [];
  if (fires.timing !== actual.timing)
    problems.push(`[相違] ${where}のタイミングが宣言(${fires.timing})と DB(${actual.timing})で食い違います`);
  if (fires.events.join(', ') !== actual.events.join(', '))
    problems.push(
      `[相違] ${where}のイベントが宣言(${fires.events.join(' or ')})と DB(${actual.events.join(' or ')})で` +
        `食い違います（宣言 "${fires.declared}"）`,
    );
  if (fires.level !== actual.level)
    problems.push(`[相違] ${where}の単位が宣言(${fires.level})と DB(${actual.level})で食い違います`);
  // 更新の列の名指し(tgattr)。列の更新で発火することを宣言の検査(T28)が当てにするので、宣言だけの列を通さない。
  if (fires.updateOf !== null && actual.events.includes('update')) {
    const declaredColumns = fires.updateOf === 'all' ? '(全部の列)' : fires.updateOf.join(', ');
    const dbColumns = actual.columns.length === 0 ? '(全部の列)' : [...actual.columns].sort().join(', ');
    if (declaredColumns !== dbColumns)
      problems.push(`[相違] ${where}の更新の列が宣言(${declaredColumns})と DB(${dbColumns})で食い違います（宣言 "${fires.declared}"）`);
  }
  return problems;
}

/**
 * **DB に既定値があるのに宣言が無い列**を落とす（列の既定値の突合のもう片方向）。
 *
 * 母集合は「作成 RPC が `p_values` から入れる列」（`rpc-expectations.ts` の `valueColumns`）に
 * 絞る —— 全列に掛けると `id` の `gen_random_uuid()` や `state` の初期状態のような
 * **entity_spec からの導出で入る既定値**がノイズになり、CHECK と同じ理由で双方向にできない。
 *
 * この向きが要るようになったのは、束 ⑳-2 で `defaults` が**作成 RPC の本文を決める入力**に
 * なったからである —— 宣言を書き忘れた列は生成本文から `coalesce` が消え、`p_values` に鍵が
 * 無い日に NULL が入る（NOT NULL なら実行時エラー、NULL 許容なら既定値が静かに効かない）。
 * 宣言してあれば、その列は本文から落ちて DB の既定値が効く（生成器がそう組み立てる）。
 */
function undeclaredDefaults(
  table: string,
  expected: DataTableExpectation,
  dbDefaults: readonly { readonly column: string }[],
): string[] {
  const inserted = new Set(
    Object.values(rpcExpectationsByName)
      .filter((rpc) => rpc.table === table && rpc.shape === 'create')
      .flatMap((rpc) => rpc.valueColumns ?? []),
  );
  return dbDefaults
    .filter((entry) => inserted.has(entry.column) && expected.defaults[entry.column] === undefined)
    .map(
      (entry) =>
        `[不足] ${table}: 列 ${entry.column} は DB に既定値がありますが data_table の defaults が宣言していません` +
        `（作成 RPC がこの列を p_values から入れるので、宣言が無いと鍵の無い日に NULL が入る。` +
        `pg_get_expr の出力どおりの式を defaults に書く）`,
    );
}

/** 既定値の式の比較用に空白を詰める（`pg_get_expr` の改行・空白の入れ方に依存しないため）。 */
function squeeze(expression: string): string {
  return expression.replace(/\s+/g, '');
}

/**
 * 関数の同一性キー（名前 + 引数型の並び。オーバーロードの残骸もここで割れる）。
 *
 * 実 DB 側の型名は Postgres の印字なので、仕様の書き方へ寄せてから鍵にする
 * （`timestamptz` と `timestamp with time zone` が別の関数に見えないように。pg-type-names.ts）。
 */
function functionKey(name: string, args: readonly string[] | string): string {
  const list = typeof args === 'string' ? specArgTypes(args) : [...args];
  return `${name}(${list.join(', ')})`;
}

let db: DbSchema;

beforeAll(async () => {
  db = await fetchSchema();
});

describe('テーブル仕様（data_table）⇔ 実 DB の突合', () => {
  it('public スキーマのテーブルの集合が期待表と一致する', () => {
    const problems = [
      ...SPEC_TABLES.filter((table) => !db.tables.includes(table)).map(
        (table) => `[不足] テーブル ${table} が DB にありません（data_table が宣言しています）`,
      ),
      ...db.tables
        .filter((table) => !SPEC_TABLES.includes(table))
        .map(
          (table) =>
            `[余分] テーブル ${table} は仕様にありません（docs/specs/backend/data/tables/ に data_table を書くか、DB から消す）`,
        ),
    ];
    expect(problems, `テーブルの閉世界が破れています:\n${problems.join('\n')}`).toEqual([]);
  });

  // **表ごとの `it` は手で並べない。** 並べるとこのファイルが**アプリの表名の一覧**になり、
  // 別題材の通し実行（`npm run samples:db` の 3 段目）は 1 本も実行できない —— 仕組みの側の突合が
  // 題材では 1 度も回らないということである。回すのは期待表のキー全部であり、注釈は
  // data_table の `test_cases` が持つ。ひな形（`tc-each`）が台帳のテスト名に当たって
  // 1 件ずつの注釈に展開される（legacy/spec-tools/lib/trace/expand-each.ts）。
  //
  // ループにしたことで「表ごとの `it` の書き忘れ」も原理的に起きない（母集合が期待表そのもの
  // なので、宣言を足せばその表はここで必ず実行される）。仕様側では verify の T3 が
  // 「表ごとの突合テストの宣言」を必須にしており、両側から漏れを塞ぐ形は変わらない。
  // tc-each {table} の宣言どおりの実体だけが DB にある
  for (const table of SPEC_TABLES) {
    it(`${table} の宣言どおりの実体だけが DB にある`, () => {
      expectTableParity(table);
    });
  }

  it('public + api スキーマの関数の集合が全表の帰属宣言の和集合と一致する', () => {
    // kind: rpc は API スキーマ方式(手順 A)で api へ移設済み(alter function ... set schema api)、
    // trigger / helper は public に残る。期待の置き場は kind から機械的に決まる
    // (legacy/spec-tools/lib/generate/render/code-api-expectations.ts の apiRpcFunctions と同じ判断)。
    const expected = new Map<
      string,
      { kind: string; schema: string; securityDefiner: boolean; bodyMd5: string | null; lookup: readonly string[] }
    >();
    for (const table of SPEC_TABLES) {
      const expectation = dataTableExpectationsByTable[table];
      for (const fn of expectation?.functions ?? []) {
        expected.set(functionKey(fn.name, fn.args), {
          kind: fn.kind,
          schema: fn.kind === 'rpc' ? 'api' : 'public',
          securityDefiner: fn.securityDefiner,
          bodyMd5: fn.bodyMd5,
          lookup: fn.lookup,
        });
      }
    }
    const actualByKey = new Map(db.functions.map((fn) => [functionKey(fn.name, fn.args), fn]));

    const problems = [
      ...[...expected.entries()].flatMap(([key, declared]) => {
        const actual = actualByKey.get(key);
        if (actual === undefined) return [`[不足] 関数 ${key} が DB にありません（data_table が帰属を宣言しています）`];
        if (actual.schema !== declared.schema)
          return [
            `[相違] 関数 ${key} は ${actual.schema} スキーマにありますが、宣言(kind: ${declared.kind})は ${declared.schema} を期待しています`,
          ];
        return [];
      }),
      ...db.functions
        .filter((fn) => !expected.has(functionKey(fn.name, fn.args)))
        .map(
          (fn) =>
            `[余分] 関数 ${fn.schema}.${functionKey(fn.name, fn.args)} はどの data_table にも帰属していません` +
            `（持ち場の表の functions に宣言するか、DB から drop する。古いシグネチャの残骸もここで割れる）`,
        ),
      // 種別の性質: trigger は返り値が trigger、**誰の権限で走るか**は期待どおり
      // (スキーマが正しい場合のみ判定)。
      ...db.functions.flatMap((fn) => {
        const declared = expected.get(functionKey(fn.name, fn.args));
        if (declared === undefined || fn.schema !== declared.schema) return [];
        if (declared.kind === 'trigger' && fn.returns !== 'trigger')
          return [`[相違] 関数 ${fn.name} は kind: trigger の宣言ですが、返り値が ${fn.returns} です`];
        // **誰の権限で実行するか**は宣言に現れない性質になりやすい —— `create or replace function`
        // は指定しなかった属性を既定に戻すので、手書きを生成物に差し替えた日に security definer が
        // 静かに落ちる（束 §17 で実際に 2 本落ちた）。期待の正は 1 本につき 1 つで、
        // rpc / helper は必ず definer・本文が生成物のトリガ関数は生成器の計画・手書きのトリガ関数は
        // data_table の functions[].security（省略は invoker）である。
        if (fn.securityDefiner !== declared.securityDefiner)
          return [
            `[相違] 関数 ${fn.name} は実 DB が security ${fn.securityDefiner ? 'definer' : 'invoker'} ですが、` +
              `宣言は ${declared.securityDefiner ? 'definer' : 'invoker'} を期待しています` +
              `（kind: ${declared.kind}。手書きのトリガ関数なら functions[].security を実 DB に合わせる）`,
          ];
        // 本文が生成物のトリガ関数は本文まで見る（生成した字面が実 DB に当たっていないことを
        // 名前の実在だけでは保証できない。定型 RPC を rpc-parity が見ているのと同じ粒度）。
        if (declared.bodyMd5 !== null && fn.bodyMd5 !== declared.bodyMd5)
          return [
            `[相違] 関数 ${fn.name} の本文が生成物と一致しません（期待 md5 ${declared.bodyMd5} / 実 DB ${fn.bodyMd5}）。` +
              `その表の ddl_migration を新しい連番で発行して当て直す`,
          ];
        // `lookup`(本文が自表を絞り込み・並べる列)を宣言した関数は、本文にその列が全部現れること。
        // T2 が索引の要求として数える宣言なので、宣言だけで本文が引かないと索引が根拠無く守られる。
        const missing = lookupColumnsMissingFromBody(fn.body, declared.lookup);
        if (missing.length > 0)
          return [
            `[相違] 関数 ${fn.name} は lookup で ${declared.lookup.join(', ')} を宣言していますが、` +
              `実 DB の本文に ${missing.join(', ')} が現れません` +
              `(本文が引く列に宣言を直すか、引かないなら lookup と対応する索引の要求を外す)`,
          ];
        return [];
      }),
    ];
    expect(problems, `関数の閉世界が破れています:\n${problems.join('\n')}`).toEqual([]);
  });
});

/**
 * 1 テーブル分の突合を実行して、食い違いを全部並べて落とす。
 *
 * 呼ぶのは期待表のキーを回すループだけである（表を名指す呼び出しはこのファイルに無い）。
 */
function expectTableParity(table: string): void {
  const expected = dataTableExpectationsByTable[table];
  if (expected === undefined) throw new Error(`期待表に ${table} がありません（generate を実行したか確認）`);
  const problems = diffTable(table, expected, db);
  expect(
    problems,
    `data_table の宣言と実 DB がずれています。正は docs/specs/backend/data/tables/${table}.md です:\n${problems.join('\n')}`,
  ).toEqual([]);
}

// トリガが効いているかの判定(純関数。実 DB の読みは上の突合。点検 20 回目 C20-7)。
describe('トリガが効いているかの判定(trigger-liveness.ts)', () => {
  it('普段どおり発火し条件の無いトリガは緑', () => {
    expect(diffLiveness('t', 'g', { enabled: 'O', condition: null }, null)).toEqual([]);
  });

  it.each([
    ['無効(disable trigger の戻し忘れ)', 'D'],
    ['replica だけ', 'R'],
    ['いつも', 'A'],
  ])('%s は赤', (_name, enabled) => {
    expect(diffLiveness('t', 'g', { enabled, condition: null }, null)).toEqual([expect.stringContaining(`発火の状態が普段どおり(O)でありません(DB: ${enabled}`)]);
  });

  it('宣言に無い when で絞ったトリガは赤', () => {
    expect(diffLiveness('t', 'g', { enabled: 'O', condition: '(new.a IS NOT NULL)' }, null)).toEqual([expect.stringContaining('発火の条件が宣言(無し)と DB(when ((new.a IS NOT NULL)))で食い違います')]);
  });

  it('宣言した when と同じ条件なら緑(Postgres の括弧と大文字を畳んで比べる)', () => {
    expect(diffLiveness('t', 'g', { enabled: 'O', condition: '((old.a IS TRUE) AND (new.a IS NOT TRUE))' }, 'old.a is true and new.a is not true')).toEqual([]);
  });

  it.each([
    ['宣言した条件が DB に無い', null, 'new.a is not null'],
    ['条件が違う', '(new.a IS NULL)', 'new.a is not null'],
  ])('%s は赤', (_name, actual, declared) => {
    expect(diffLiveness('t', 'g', { enabled: 'O', condition: actual }, declared)).toEqual([expect.stringContaining('発火の条件が宣言')]);
  });

  it('定義文の WHEN 句を取り出す', () => {
    expect(whenClause('CREATE TRIGGER g BEFORE UPDATE ON public.t FOR EACH ROW WHEN ((new.a IS DISTINCT FROM old.a)) EXECUTE FUNCTION f()')).toBe('(new.a IS DISTINCT FROM old.a)');
    expect(whenClause('CREATE TRIGGER g BEFORE UPDATE ON public.t FOR EACH ROW EXECUTE FUNCTION f()')).toBeNull();
  });
});

// 不変条件の書き込みの端の覆い(片側しか見ない執行点を名指す。fix25s)。端の判定は生成物 invariantEdgeGaps、受け入れは理由つきの閉じた表。
describe('不変条件の書き込みの端の覆い(invariant-edge-accepts.ts)', () => {
  it('覆われていない端は全部、理由つきで受け入れた行に名指されていて、要らなくなった行が無い', () => {
    const problems = edgeGapProblems(invariantEdgeGaps, INVARIANT_EDGE_ACCEPTS, dataTableInvariantTestCaseIds);
    expect(problems, `不変条件の書き込みの端が覆われていません:\n${problems.join('\n')}`).toEqual([]);
  });

  it('表に無い端・要らなくなった行・理由の無い行・試験の ID の無い行は赤', () => {
    const gap = { invariant: 'INV-X-001', table: 't', edge: 'update of a' };
    const test = 'TC-TABLE-T-001';
    const registry = { t: { 'INV-X-001': [test] } };
    expect(edgeGapProblems([gap], [], registry)).toEqual([expect.stringContaining('[覆われていない端] INV-X-001 / t / update of a')]);
    expect(edgeGapProblems([], [{ ...gap, reason: 'r', test }], registry)).toEqual([expect.stringContaining('[要らなくなった受け入れ] INV-X-001 / t / update of a')]);
    expect(edgeGapProblems([gap], [{ ...gap, reason: ' ', test }], registry)).toEqual([expect.stringContaining('[理由の無い受け入れ]')]);
    expect(edgeGapProblems([gap], [{ ...gap, reason: 'r', test: '' }], registry)).toEqual([expect.stringContaining('[試験の無い受け入れ]')]);
    expect(edgeGapProblems([gap], [{ ...gap, reason: 'r', test: 'あとで書く' }], registry)).toEqual([expect.stringContaining('[試験の無い受け入れ]')]);
    expect(edgeGapProblems([gap], [{ ...gap, reason: 'r', test }], registry)).toEqual([]);
    // 別の表の登録簿にだけある ID は、その行の表の範囲に無いので赤(点検 D25s2-3)。
    expect(edgeGapProblems([gap], [{ ...gap, reason: 'r', test }], { u: { 'INV-X-001': [test] } })).toEqual([expect.stringContaining('[試験の無い受け入れ]')]);
    // 同じ表の別の不変条件の試験の ID も赤(点検 D25s3-5)。
    expect(edgeGapProblems([gap], [{ ...gap, reason: 'r', test }], { t: { 'INV-X-002': [test] } })).toEqual([expect.stringContaining('[試験の無い受け入れ]')]);
  });
});
