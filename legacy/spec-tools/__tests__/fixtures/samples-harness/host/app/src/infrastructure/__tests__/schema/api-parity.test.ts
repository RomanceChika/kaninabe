/**
 * API スキーマ(`api`)の期待(entity_spec + access_spec + data_table)⇔ 実 DB の突合。
 *
 * 仕様: docs/design/security-surface-proposal.md §2(なぜ)
 *       docs/rules/architecture/system/backend/ARCH-BE-0016-read-path.md(読み取り経路)
 *       docs/specs/domain/{aggregate}/access.md(reads / fields_hidden)
 *       生成物: app/src/domain/generated/api-expectations.ts
 *       migration: supabase/migrations/20260904000037_api_schema.sql(手書き。RLS ポリシーと
 *       同じ流儀で、SQL は手で書いて期待表と突き合わせる)
 *
 * 見るのは 6 つ。
 *   (a) pg_views(schema api)の集合 = 期待ビュー(apiViews のキー)+ 内部ビュー(apiInternalViews。閉世界)。
 *       内部ビューは「外から完全に消える側」の一覧であり、生成物かどうかとは別軸である ——
 *       列の正が仕組みの設計図にある `jobs` は両方に載る(列も突き合わせる)
 *   (b) 各ビューの列 = 期待表の列(information_schema.columns。select * を使っていないことの担保)
 *   (c) 各ビューが security_invoker = true であること(pg_class.reloptions。行の防御を変えていない証拠)
 *   (d) マスク列ごとに can_see_{table}_{column} 関数が pg_proc(schema api)に実在し security invoker(点検 3 回目 A3-5)
 *       であること(述語の中身そのものは列の見張りテスト guarantees/hidden-columns-masked.test.ts が見る)
 *   (e) pg_proc(schema api)の関数集合 = 期待 RPC(apiRpcFunctions)+ マスク述語 + ヘルパ(apiHelpers)
 *       の閉世界(余分も不足も赤。トリガ関数・RLS 補助関数は public に残るので対象外)
 *   (f) **ACL(ビュー × ロール × 権限)の閉世界**: 期待(`apiViewAcl`)は全ロールぶんの権限の
 *       集合であり、権限を 1 つも持たないロールも空の配列で載っている。実 DB は `relacl` を
 *       `aclexplode` で開いて読み(**所有者への付与だけを外す**)、集合が一致することを
 *       **両方向**で見る。宣言に無いロール(`PUBLIC` を含む)への付与も落とす。
 *       `has_table_privilege` を権限名の一覧で回していたころは、**`PUBLIC` への付与**
 *       (ロールを名指さずに anon / authenticated へ届く経路)と**一覧に無い権限**
 *       (`MAINTAIN` は Postgres 17 で足された)が閉世界の外に落ちていた —— 基表側
 *       (`ddl-parity`)が先に `aclexplode` へ移っており、surface のビューだけが旧い読み方だった。
 *       その上で「直接書き込みが開いていない」「内部ビューは surface から読めない」という 2 つの
 *       性質は、同じ ACL の行から**名指しで**もう一度確かめる(閉世界が一致していても、
 *       何が守られているのかが読めるようにするため)
 *   (g) 土台の 3 本(apiBaseFunctions): **本文の md5** が生成物(lib/sql/api-base.ts)と一致し、
 *       `grant execute` の宛先が宣言どおりで PUBLIC には開いていないこと。(e) は名前の実在だけを
 *       見るので、`api.is_end_user()` が `select true` に書き換わっても全部緑になる ——
 *       隠し列のマスクとビューの `security_invoker` はその 1 点に寄りかかっている(束 ③-2 の前提)
 *
 * pg_catalog は supabase-js(PostgREST)からは読めないため、ローカル Postgres に直接つないで
 * 読む(policy-parity / data-table-parity / rpc-parity と同じ選択)。
 */

import { createHash } from 'node:crypto';
import { Client } from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  apiBaseFunctions,
  apiHelpers,
  apiInternalViews,
  apiRpcFunctions,
  apiViewAcl,
  apiViews,
} from '@/domain/generated/api-expectations';
import { aclRowsSql } from './acl-sql';

/**
 * 突合の対象ビュー(期待表のキー + 内部ビュー apiInternalViews)。
 *
 * **2 つは排他ではない。** 列の正が仕組みの設計図にある内部テーブル(`api.jobs`)は
 * 両方に載る —— 列は `apiViews` で突き合わせ、surface のロールから完全に消えることは
 * `apiInternalViews` の側で名指しに確かめる。だから和は集合にしてから並べる。
 */
const EXPECTED_VIEWS = [...new Set([...Object.keys(apiViews), ...apiInternalViews])].sort();

/** 書き込み系の 3 権限(writes_only_via_rpc をビューにも拡張)。 */
const WRITE_PRIVILEGES = ['INSERT', 'UPDATE', 'DELETE'] as const;

/** 直接書き込み・jobs の SELECT を許してはいけない 2 ロール。 */
const UNPRIVILEGED_ROLES = ['anon', 'authenticated'] as const;

/** 実 DB の ACL 1 行(ビュー × ロール × 権限)。 */
interface AclRow {
  readonly view: string;
  readonly role: string;
  readonly privilege: string;
}

/**
 * 1 ビュー分の ACL の食い違いを列挙する(**両方向・全ロール**)。
 *
 * 期待は「ビュー × ロール → 権限の集合」の全数であり、権限を 1 つも持たないロールも空の
 * 配列で載っている。だから見方は 1 つで足りる —— 宣言と実 DB の集合が一致すること。
 * 片方向(宣言した権限が在ること)だけでは、宣言に無い権限が静かに付いている状態を
 * 素通しする(基表側の `ddl-parity` が同じ理由で同じ形を持っている)。
 */
function diffAcl(view: string, rows: readonly AclRow[]): string[] {
  const expected = apiViewAcl[view] ?? [];
  const held = new Map<string, string[]>();
  for (const row of rows.filter((entry) => entry.view === view)) {
    held.set(row.role, [...(held.get(row.role) ?? []), row.privilege]);
  }
  const problems: string[] = [];
  for (const entry of expected) {
    const allowed = entry.privileges.map((privilege) => privilege.toUpperCase());
    const actual = held.get(entry.role) ?? [];
    held.delete(entry.role);
    problems.push(
      ...allowed
        .filter((privilege) => !actual.includes(privilege))
        .map((privilege) => `[不足] api.${view}: ${entry.role} に ${privilege} がありません(宣言が要求しています)`),
      ...actual
        .filter((privilege) => !allowed.includes(privilege))
        .map(
          (privilege) =>
            `[余分] api.${view}: ${entry.role} に ${privilege} が付いています` +
            `(宣言に無い権限は「できてはいけないことができる」状態そのものである)`,
        ),
    );
  }
  for (const [role, privileges] of held) {
    problems.push(
      `[余分] api.${view}: 宣言に無いロール ${role} が権限 ${privileges.sort().join(' / ')} を持っています` +
        `(PUBLIC への付与はロールを名指さずに面へ届く)`,
    );
  }
  return problems;
}

/** 実 DB から読んだ `api` スキーマの実体(1 回読んで全テストで使い回す)。 */
interface ApiSchema {
  readonly viewNames: readonly string[];
  readonly columns: ReadonlyMap<string, readonly string[]>;
  readonly securityInvoker: ReadonlyMap<string, boolean>;
  readonly functions: ReadonlyMap<
    string,
    {
      readonly securityDefiner: boolean;
      /** 本文(`prosrc`)の md5。土台の 2 本だけが突合の対象である。 */
      readonly sourceMd5: string;
      /** `proacl` の各項(`{ロール}=X/{付与者}`。空文字で始まる項は PUBLIC への付与)。 */
      readonly acl: readonly string[];
      /** 所有者のロール名(`proacl` に必ず自分への付与として現れるので、閉世界から除く)。 */
      readonly owner: string;
      /** 関数に付いた設定(`set search_path = ''` は `search_path=""` として載る)。 */
      readonly config: readonly string[];
    }
  >;
  /**
   * 実 DB の ACL(`relacl` を `aclexplode` で開いた 1 行 = ビュー × ロール × 権限)。
   *
   * **所有者への付与だけを外す**(`relacl` には必ず `{所有者}=arwdDxtm/{所有者}` が載る)。
   * それ以外は権限の名前で絞らずに全部読む —— 名前の一覧を持つと、Postgres が足した新しい
   * 権限が閉世界の外に落ちる。`PUBLIC` への付与はロール名 `PUBLIC` として載る。
   */
  readonly acl: readonly AclRow[];
}

/** ローカル Postgres から突合に要る実体を全部読む。 */
async function fetchApiSchema(): Promise<ApiSchema> {
  const connectionString = process.env['SUPABASE_DB_URL'];
  if (connectionString === undefined || connectionString === '') {
    throw new Error('環境変数 SUPABASE_DB_URL が設定されていません(@kaninabe/runtime/testing/local/local-supabase.mts)。');
  }
  const client = new Client({ connectionString });
  await client.connect();
  try {
    const views = await client.query<{ viewname: string }>(
      `select viewname from pg_views where schemaname = 'api' order by viewname`,
    );
    const columns = await client.query<{ table_name: string; column_name: string }>(
      `select table_name, column_name
         from information_schema.columns
        where table_schema = 'api'
        order by table_name, ordinal_position`,
    );
    const options = await client.query<{ relname: string; reloptions: string[] | null }>(
      `select c.relname, c.reloptions
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'api' and c.relkind = 'v'`,
    );
    const functions = await client.query<{
      proname: string;
      prosecdef: boolean;
      source_md5: string;
      acl: string[] | null;
      owner: string;
      config: string[] | null;
    }>(
      `select p.proname, p.prosecdef, md5(p.prosrc) as source_md5,
              coalesce(p.proacl::text[], array[]::text[]) as acl,
              pg_get_userbyid(p.proowner) as owner,
              p.proconfig as config
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'api' and p.prokind = 'f'`,
    );
    // ACL は `relacl` をそのまま開く(`has_table_privilege` を権限名の一覧で回さない)。
    // 一覧で回すと、その一覧に無い権限と PUBLIC への付与が閉世界の外に落ちる —— 基表側
    // (`ddl-parity`)は先にこの読み方へ移っており、surface のビューだけが旧いままだった。
    // 読み方そのものは `acl-sql.ts` の 1 本に寄せてある(2 つの突合が同じ断片を使う)。
    const acl = await client.query<AclRow>(aclRowsSql('api', 'v', 'view'));

    const columnsByTable = new Map<string, string[]>();
    for (const row of columns.rows) {
      const list = columnsByTable.get(row.table_name) ?? [];
      list.push(row.column_name);
      columnsByTable.set(row.table_name, list);
    }
    const securityInvoker = new Map(
      options.rows.map((row) => [row.relname, (row.reloptions ?? []).includes('security_invoker=true')]),
    );
    const functionMap = new Map(
      functions.rows.map((row) => [
        row.proname,
        {
          securityDefiner: row.prosecdef,
          sourceMd5: row.source_md5,
          acl: row.acl ?? [],
          owner: row.owner,
          config: row.config ?? [],
        },
      ]),
    );

    return {
      viewNames: views.rows.map((row) => row.viewname),
      columns: columnsByTable,
      securityInvoker,
      functions: functionMap,
      acl: acl.rows,
    };
  } finally {
    await client.end();
  }
}

let db: ApiSchema;

beforeAll(async () => {
  db = await fetchApiSchema();
});

describe('api スキーマのビュー(entity_spec + access_spec)⇔ 実 DB の突合', () => {
  it('pg_views(schema api)の集合が期待ビュー + jobs と一致する(閉世界)', () => {
    const problems = [
      ...EXPECTED_VIEWS.filter((name) => !db.viewNames.includes(name)).map(
        (name) => `[不足] api.${name} が DB にありません(apiViews が宣言しています。migration を足すか宣言を直す)`,
      ),
      ...db.viewNames
        .filter((name) => !EXPECTED_VIEWS.includes(name))
        .map(
          (name) =>
            `[余分] api.${name} は仕様にありません(access_spec を書いて期待表に載せるか、DB から view を消す)`,
        ),
    ];
    expect(problems, `api スキーマのビューの閉世界が破れています:\n${problems.join('\n')}`).toEqual([]);
  });

  for (const [table, expectation] of Object.entries(apiViews)) {
    // この it が見るのは列の**存在**だけ(information_schema.columns の名前の集合が entity_spec と
    // 一致するか)であり、マスク列が実際に隠れているか(CASE 式が効いているか)は見ない。
    // マスクの**実効性**(見せてよい人には値・それ以外には NULL)は
    // guarantees/hidden-columns-masked.test.ts が実際のロールで読んで確かめる。
    it(`api.${table} の列が entity_spec の全列と一致する(存在だけを見る。select * を使っていない)`, () => {
      const actual = db.columns.get(table) ?? [];
      const expectedColumns = [...expectation.columns].sort();
      const actualColumns = [...actual].sort();
      const problems = [
        ...expectedColumns
          .filter((name) => !actualColumns.includes(name))
          .map((name) => `[不足] api.${table}.${name} が DB にありません`),
        ...actualColumns
          .filter((name) => !expectedColumns.includes(name))
          .map((name) => `[余分] api.${table}.${name} は entity_spec にありません(select * になっていないか確認)`),
      ];
      expect(problems, `api.${table} の列がずれています:\n${problems.join('\n')}`).toEqual([]);
    });

    it(`api.${table} が security_invoker = true である(行の防御=public の RLS が効く)`, () => {
      expect(db.securityInvoker.get(table)).toBe(true);
    });

    for (const masked of expectation.masked) {
      // 保証の公式見張りテストが
      // 持つ(実際のロールで読んで確かめる行動の検証)。ここは api スキーマの構造検査の一環として
      // 述語関数の実在だけを見る(注釈の二重付けを避けるため注釈は付けない)。
      it(`api.${table}.${masked.column} の隠し列述語 can_see_${table}_${masked.column} が security invoker で実在する(直接呼んでも RLS を越えない)`, () => {
        const fn = db.functions.get(`can_see_${table}_${masked.column}`);
        expect(fn, `述語関数 can_see_${table}_${masked.column} が api スキーマにありません`).toBeDefined();
        expect(fn?.securityDefiner).toBe(false);
      });
    }
  }

  for (const view of apiInternalViews) {
    it(`api.${view}(内部ビュー)も security_invoker = true である`, () => {
      expect(db.securityInvoker.get(view)).toBe(true);
    });
  }
});

describe('api スキーマの関数(RPC + マスク述語 + ヘルパ)の閉世界', () => {
  it('pg_proc(schema api)の関数集合が期待(RPC + 述語 + ヘルパ)と一致する', () => {
    const maskedFunctions = Object.entries(apiViews).flatMap(([table, expectation]) =>
      expectation.masked.map((masked) => `can_see_${table}_${masked.column}`),
    );
    const expected = new Set([...apiRpcFunctions, ...maskedFunctions, ...apiHelpers]);
    const actual = new Set(db.functions.keys());

    const problems = [
      ...[...expected].filter((name) => !actual.has(name)).map((name) => `[不足] api.${name} が DB にありません`),
      ...[...actual]
        .filter((name) => !expected.has(name))
        .map(
          (name) =>
            `[余分] api.${name} はどの期待(RPC / マスク述語 / ヘルパ)にもありません(仕様に無い関数が api にあります)`,
        ),
    ];
    expect(problems, `api スキーマの関数の閉世界が破れています:\n${problems.join('\n')}`).toEqual([]);
  });
});

describe('api スキーマの土台 3 本(本文・実行主体の属性・権限)', () => {
  for (const expected of apiBaseFunctions) {
    it(`api.${expected.name}() の本文が生成物と一致する(md5)`, () => {
      const actual = db.functions.get(expected.name);
      expect(actual, `api.${expected.name}() が DB にありません`).toBeDefined();
      expect(
        actual?.sourceMd5,
        `api.${expected.name}() の本文が仕様(legacy/spec-tools/lib/sql/api-base.ts)と食い違います。` +
          `期待する本文:${expected.source}`,
      ).toBe(createHash('md5').update(expected.source).digest('hex'));
    });

    it(`api.${expected.name}() の実行主体の属性が宣言どおり(持ち主の権限で実行する関数は search_path が空)`, () => {
      const actual = db.functions.get(expected.name);
      expect(actual?.securityDefiner, `api.${expected.name}() の security definer が宣言(definer: ${String(expected.definer)})と食い違います`).toBe(expected.definer);
      // 持ち主の権限で実行する関数は、呼び出し側の検索パスで名前を引かせない(空にして、本文は全てスキーマ修飾)。
      expect(actual?.config, `api.${expected.name}() の set search_path が宣言と食い違います`).toEqual(expected.definer ? ['search_path=""'] : []);
    });

    it(`api.${expected.name}() の実行権限が宣言どおりで、PUBLIC には開いていない`, () => {
      const actual = db.functions.get(expected.name);
      // 所有者は `proacl` に必ず自分への付与として現れる(`{owner}=X/{owner}`)ので閉世界から除く。
      const executors = (actual?.acl ?? [])
        .filter((item) => item.includes('=X'))
        .map((item) => item.split('=')[0] ?? '')
        .filter((role) => role !== actual?.owner);
      const problems = [
        ...expected.grantees
          .filter((role) => !executors.includes(role))
          .map((role) => `[不足] ${role} に execute がありません`),
        ...executors
          .filter((role) => role !== '' && !expected.grantees.includes(role))
          .map((role) => `[余分] ${role} に execute が付いています(宣言に無い呼び出し主体)`),
        ...(executors.includes('') ? ['[余分] PUBLIC に execute が付いています(revoke all が抜けています)'] : []),
      ];
      expect(problems, `api.${expected.name}() の実行権限がずれています:\n${problems.join('\n')}`).toEqual([]);
    });
  }
});

describe('api ビューの ACL の閉世界(ビュー × ロール × 権限)', () => {
  it('ACL を読んだ対象が 1 枚も欠けていない(空の突合で緑になる形を塞ぐ)', () => {
    expect(Object.keys(apiViewAcl).sort()).toEqual(EXPECTED_VIEWS);
    expect(db.acl.length).toBeGreaterThan(0);
  });

  for (const view of EXPECTED_VIEWS) {
    it(`api.${view} の ACL が宣言の全数と一致する(両方向。PUBLIC への付与も落ちる)`, () => {
      const problems = diffAcl(view, db.acl);
      expect(problems, `api.${view} の ACL がずれています:\n${problems.join('\n')}`).toEqual([]);
    });
  }
});

describe('api ビューへの直接書き込みは開いていない(writes_only_via_rpc の拡張)', () => {
  // 保証の公式見張りテストが持つ
  // (母集合を public テーブル + api ビューへ拡張済み)。ここは api スキーマの構造検査の一環として
  // 同じ性質を確かめる(注釈の二重付けを避けるため注釈は付けない)。
  // 上の閉世界が一致していれば論理的には従うが、**何が守られているのか**を名指しで残す。
  it('anon / authenticated は api の全ビューで INSERT / UPDATE / DELETE を持たない', () => {
    const violations = db.acl.filter(
      (row) =>
        (UNPRIVILEGED_ROLES as readonly string[]).includes(row.role) &&
        (WRITE_PRIVILEGES as readonly string[]).includes(row.privilege),
    );
    expect(
      violations,
      `直接書き込みが開いている api ビューがあります:\n${violations
        .map((v) => `${v.view}: ${v.role} に ${v.privilege} が許可されています`)
        .join('\n')}`,
    ).toEqual([]);
  });

  for (const view of apiInternalViews) {
    it(`anon / authenticated は api.${view}(内部ビュー)を SELECT できない(内部テーブルは面から完全に消える)`, () => {
      // `PUBLIC` への付与もここで落ちる —— ロールを名指さない grant は anon / authenticated へ届く。
      const violations = db.acl.filter(
        (row) =>
          row.view === view &&
          row.privilege === 'SELECT' &&
          ((UNPRIVILEGED_ROLES as readonly string[]).includes(row.role) || row.role === 'PUBLIC'),
      );
      expect(
        violations,
        `api.${view} が anon/authenticated から読めます:\n${violations.map((v) => `${v.role} に SELECT が許可されています`).join('\n')}`,
      ).toEqual([]);
    });
  }
});
