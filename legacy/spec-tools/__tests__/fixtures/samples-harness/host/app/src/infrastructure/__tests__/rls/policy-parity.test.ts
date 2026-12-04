/**
 * 期待 RLS ポリシー表 ⇔ 実 DB（pg_policies）の突合。
 *
 * 仕様: docs/specs/domain/{aggregate}/access.md の `reads`
 *       生成物: app/src/domain/generated/rls-expectations.ts（閉世界の期待）
 *       方式の正: docs/rules/architecture/specification/backend/ARCH-SP-BE-0001-backend-spec-structure.md
 *
 * 「仕様に書いたのにポリシーが無い」と「仕様に無いポリシーが DB にある」の**両方向**を落とす。
 *
 * 閉世界の範囲:
 *   - 対象は **public スキーマの全テーブル**。`access_spec` を持つテーブル（期待表のキー）は
 *     名前の集合が一致すること、内部テーブル（jobs / domain_events）は読み取りポリシーが
 *     1 つも無いことを期待する。どちらにも載っていないテーブルが現れたら落とす
 *     （新しいテーブルが検査の外側に静かに増えるのを防ぐ）。
 *   - `for all` のポリシー（`cmd = 'ALL'`）は、読めてしまう以上ここで見なければ検査に漏れが出る。
 *     対象テーブルにあれば無条件で「余分」として落とす（読み取りは `for select` に分けて書く）。
 *   - **書き込みのポリシー（`for insert` / `for update` / `for delete`）も読む**（点検 5 回目 A5-3）。書き込みは service_role の
 *     RPC だけなので期待は 0 本で、1 本でもあれば「余分」として落とす。以前は SELECT / ALL しか読まず、消したはずの直接 UPDATE の
 *     ポリシーが migration の作り直しで残っていても気づけなかった。判定の純関数は `policy-closed-world.ts`。
 *
 * **見方は 2 つである（束 ⑳-4a）。**
 *
 * ① **名前の過不足**（期待表 ⇔ `pg_policies` の閉世界）。
 * ② **本文の意味**（生成した SQL ⇔ 実 DB）。`policies_migration` が宣言する生成ファイルを
 *    **トランザクションの中で適用して** `pg_policies` を読み直し、適用前の姿と `qual` /
 *    `roles` / `cmd` / `permissive` / `with_check` を比べて rollback する。**正規化器は
 *    自作しない** —— 両側とも Postgres の `pg_get_expr` を通った字面なので、文字列一致で
 *    「意味が同じか」がそのまま分かる。名前だけを見ていたころは、`..._within_company_id` と
 *    いう名前のポリシーに `using (true)` と書いても全部緑だった。
 *
 * RLS 補助関数（`public.is_{ロール}()`）も同じ理由で、同じ方式で突き合わせる —— ポリシーの
 * `qual` は関数名しか持たないので、関数の中身が変わっても ② では気づけない。**比べるのは
 * `pg_get_functiondef` の全文**（署名・戻り型・`language` / `stable` / `security definer` /
 * `set search_path` の属性・本体）であり、`$$` の中身だけではない —— この束は「ポリシーの中から
 * 実行者の集約を読むと再帰する」を **`security definer` で回避する**ことに明示的に寄りかかって
 * おり、`search_path` が落ちれば security definer 関数はそのまま乗っ取り面になる。属性は
 * 保証の土台そのものなので、本体と同じ検査の範囲に入れる。
 *
 * 両側を `pg_get_functiondef` に通すのは**正規化器を自作しないため**である（②と同じ理由）——
 * 生成ファイルの字面（`set search_path = public`）と Postgres が書き戻す字面
 * （`SET search_path TO 'public'`）は別物なので、テキストを直接比べると「同じ意味の別の書き方」を
 * 人が表にして持つことになる。生成ファイルはトランザクションの中で適用し、その姿を
 * 同じ関数で読み直して比べ、必ず rollback する。
 *
 * `pg_policies` は pg_catalog のビューで supabase-js（PostgREST）からは読めないため、
 * ローカル Postgres に直接つないで読む。**本番 DB に突合のための恒久物（内省用の関数など）を
 * 置かない**ための選択であり、接続情報はテスト基盤（@kaninabe/runtime/testing/local/local-supabase.mts）由来の
 * ローカル専用の値である。
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';
import { describe, expect, it } from 'vitest';
import {
  rlsHelperMigrations,
  rlsPolicyMigrations,
  rlsSelectExpectationsByTable,
} from '@/domain/generated/rls-expectations';
import { internalTables } from '@/domain/generated/data-table-expectations';
import { policyRowProblems, selectPoliciesByTable } from './policy-closed-world';
import type { PolicyRow } from './policy-closed-world';

/** 生成した migration の置き場（リポジトリルートからの相対。rpc-parity と同じ選択）。 */
const MIGRATIONS_DIR = path.join(process.cwd(), '..', 'supabase', 'migrations');

/** 突合の対象テーブル（期待表のキー = access_spec を持つテーブル）。 */
const SPEC_TABLES = Object.keys(rlsSelectExpectationsByTable).sort();

/**
 * `access_spec` を持たない内部テーブル。読み取りポリシーが 1 つも無いことが期待。
 *
 * 正は data_table の `internal: true` 宣言（生成: data-table-expectations.ts）。
 * 載っている行為は「このテーブルは誰にも読ませない」という宣言であり、以前ここに
 * 手書きしていた一覧は data_table の開設に伴い生成物へ移した（二重の正にしない）。
 */
const INTERNAL_TABLES = internalTables;

/** ローカル Postgres から、public スキーマのテーブル名を全件読む(閉世界の完全性の材料)。 */
async function fetchPublicTableNames(): Promise<string[]> {
  const connectionString = process.env['SUPABASE_DB_URL'];
  if (connectionString === undefined || connectionString === '') {
    throw new Error('環境変数 SUPABASE_DB_URL が設定されていません（@kaninabe/runtime/testing/local/local-supabase.mts）。');
  }
  const client = new Client({ connectionString });
  await client.connect();
  try {
    const result = await client.query<{ relname: string }>(
      `select c.relname
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'
        order by c.relname`,
    );
    return result.rows.map((row) => row.relname);
  } finally {
    await client.end();
  }
}

/** ローカル Postgres から、public スキーマのポリシーを**全コマンド**で全件読む(書き込みのポリシーも閉世界に入れる)。 */
async function fetchPolicies(): Promise<PolicyRow[]> {
  const connectionString = process.env['SUPABASE_DB_URL'];
  if (connectionString === undefined || connectionString === '') {
    throw new Error('環境変数 SUPABASE_DB_URL が設定されていません（@kaninabe/runtime/testing/local/local-supabase.mts）。');
  }
  const client = new Client({ connectionString });
  await client.connect();
  try {
    const result = await client.query<{ tablename: string; policyname: string; cmd: string }>(
      `select tablename, policyname, cmd
         from pg_policies
        where schemaname = 'public'
        order by tablename, policyname`,
    );
    return result.rows.map((row) => ({ table: row.tablename, policy: row.policyname, cmd: row.cmd }));
  } finally {
    await client.end();
  }
}

/** `access_spec` を持つテーブル 1 つ分の過不足を、人が直せる文面にする。 */
function diffSpecTable(table: string, actual: readonly string[]): string[] {
  const expected = rlsSelectExpectationsByTable[table] ?? [];
  return [
    ...expected
      .filter((name) => !actual.includes(name))
      .map(
        (name) =>
          `[不足] ${table}: ポリシー ${name} が DB にありません` +
          `（access_spec の reads が要求しています。supabase/migrations/ に create policy を足すか、reads の宣言を直す）`,
      ),
    ...actual
      .filter((name) => !expected.includes(name))
      .map(
        (name) =>
          `[余分] ${table}: ポリシー ${name} は仕様にありません` +
          `（仕様に無い可視性が DB にあります。ポリシーを消すか、access_spec の reads に宣言してから再生成する）`,
      ),
  ];
}

describe('RLS の読み取りポリシー（期待表 ⇔ pg_policies）', () => {
  it('access_spec から生成した期待どおりの select ポリシーだけが存在する', async () => {
    const rows = await fetchPolicies();

    // ALL と書き込みのポリシーは policyRowProblems が別途「余分」として落とすので、名前の集合には混ぜない。
    const bySpecTable = selectPoliciesByTable(rows, SPEC_TABLES);
    const problems = [
      ...SPEC_TABLES.flatMap((table) => diffSpecTable(table, bySpecTable.get(table) ?? [])),
      ...rows.flatMap((row) => policyRowProblems(row, { specTables: SPEC_TABLES, internalTables: INTERNAL_TABLES })),
    ];

    expect(
      problems,
      `期待ポリシー表と実 DB がずれています。正は access_spec の reads です:\n${problems.join('\n')}`,
    ).toEqual([]);
  });
});

describe('閉世界の完全性（保証台帳: policy_parity — 行が返らない ≠ ポリシーの過不足なし）', () => {
  it('public スキーマの全テーブルが期待表(SPEC_TABLES)か内部テーブル(INTERNAL_TABLES)のどちらかに分類されている', async () => {
    const tables = await fetchPublicTableNames();
    const known = new Set([...SPEC_TABLES, ...INTERNAL_TABLES]);
    const unclassified = tables.filter((table) => !known.has(table));

    expect(
      unclassified,
      `未分類のテーブルがあります（access_spec を書いて期待表に載せるか、内部テーブルとして data_table に internal: true を宣言する）:\n${unclassified.join('\n')}`,
    ).toEqual([]);
  });
});

/** ポリシー 1 本の**意味**(Postgres が正規化した述語と、効かせる相手)。 */
interface PolicyShape {
  readonly cmd: string;
  readonly permissive: string;
  readonly roles: string;
  readonly qual: string;
  readonly withCheck: string;
}

/** ローカル Postgres につなぐ(接続情報はテスト基盤由来のローカル専用の値)。 */
async function connect(): Promise<Client> {
  const connectionString = process.env['SUPABASE_DB_URL'];
  if (connectionString === undefined || connectionString === '') {
    throw new Error('環境変数 SUPABASE_DB_URL が設定されていません（@kaninabe/runtime/testing/local/local-supabase.mts）。');
  }
  const client = new Client({ connectionString });
  await client.connect();
  return client;
}

/**
 * select ポリシーの意味を `{テーブル}.{ポリシー名}` で引ける形に読む。
 *
 * `qual` は `pg_get_expr` を通った字面である —— **どちら側も同じ関数が正規化するので、
 * 突合のための正規化器を自作する必要が無い**（束 ⑳-4a の設計 §1 (4)）。
 */
async function fetchPolicyShapes(client: Client): Promise<Map<string, PolicyShape>> {
  const result = await client.query<{
    tablename: string;
    policyname: string;
    cmd: string;
    permissive: string;
    roles: string;
    qual: string | null;
    with_check: string | null;
  }>(
    `select tablename, policyname, cmd, permissive, roles::text as roles, qual, with_check
       from pg_policies
      where schemaname = 'public' and cmd = 'SELECT'
      order by tablename, policyname`,
  );
  return new Map(
    result.rows.map((row) => [
      `${row.tablename}.${row.policyname}`,
      {
        cmd: row.cmd,
        permissive: row.permissive,
        roles: row.roles,
        qual: row.qual ?? '',
        withCheck: row.with_check ?? '',
      },
    ]),
  );
}

/**
 * 生成ファイルを**トランザクションの中で**適用して、そのあとのポリシーの姿を読む。
 *
 * 本番 DB に突合のための恒久物を置かないのと同じ理由で、**恒久的な変更も残さない** ——
 * 適用と読み直しを 1 つのトランザクションで済ませ、必ず rollback する。
 */
async function fetchGeneratedShapes(client: Client): Promise<Map<string, PolicyShape>> {
  await client.query('begin');
  try {
    for (const migration of Object.values(rlsPolicyMigrations)) {
      await client.query(readFileSync(path.join(MIGRATIONS_DIR, migration), 'utf-8'));
    }
    return await fetchPolicyShapes(client);
  } finally {
    await client.query('rollback');
  }
}

/** 生成物が宣言する表のポリシーだけを比べる(ほかの表の名前の過不足は上の突合が見る)。 */
function generatedTables(): ReadonlySet<string> {
  return new Set(Object.keys(rlsPolicyMigrations));
}

/** 意味が食い違う 1 本を、人が直せる文面にする。 */
function diffShape(key: string, expected: PolicyShape | undefined, actual: PolicyShape | undefined): string[] {
  if (expected === undefined) {
    return [
      `[余分] ${key}: 実 DB にあるが生成物は作りません` +
        `（access_spec の reads に宣言してから再生成するか、ポリシーを消す migration を書く）`,
    ];
  }
  if (actual === undefined) {
    return [
      `[不足] ${key}: 生成物が作るポリシーが実 DB にありません` +
        `（npm run generate のあと supabase migration up を流したか確認する）`,
    ];
  }
  const fields: readonly (readonly [string, string, string])[] = [
    ['using', expected.qual, actual.qual],
    ['with check', expected.withCheck, actual.withCheck],
    ['対象ロール', expected.roles, actual.roles],
    ['cmd', expected.cmd, actual.cmd],
    ['permissive', expected.permissive, actual.permissive],
  ];
  return fields
    .filter(([, want, got]) => want !== got)
    .map(
      ([label, want, got]) =>
        `[相違] ${key}: ${label} が生成物とずれています\n  生成物: ${want}\n  実 DB : ${got}` +
        `\n  （正は access_spec の reads。migration を当て直すか、仕様を直して再生成する）`,
    );
}

describe('RLS の読み取りポリシーの本文（生成 SQL ⇔ 実 DB の意味）', () => {
  it('生成した RLS ポリシーの USING 句が実 DB のポリシーと一致する', async () => {
    const client = await connect();
    try {
      const actual = await fetchPolicyShapes(client);
      const expected = await fetchGeneratedShapes(client);
      const tables = generatedTables();
      const keys = [...new Set([...expected.keys(), ...actual.keys()])]
        .filter((key) => tables.has(key.slice(0, key.indexOf('.'))))
        .sort();
      const problems = keys.flatMap((key) => diffShape(key, expected.get(key), actual.get(key)));

      expect(
        problems,
        `RLS ポリシーの意味が生成物とずれています。正は access_spec の reads です:\n${problems.join('\n')}`,
      ).toEqual([]);
    } finally {
      await client.end();
    }
  });
});

/** 空白の揺れだけを潰す（両側とも `pg_get_functiondef` を通った字面なので、これだけでよい）。 */
function normalized(definition: string): string {
  return definition.split(/\s+/).join(' ').trim();
}

/** ローカル Postgres から、public スキーマの関数の定義を全文で読む。 */
async function fetchHelperDefs(client: Client): Promise<ReadonlyMap<string, string>> {
  const result = await client.query<{ name: string; def: string }>(
    `select p.proname as "name", pg_get_functiondef(p.oid) as "def"
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prokind = 'f'`,
  );
  return new Map(result.rows.map((row) => [row.name, row.def]));
}

/**
 * 生成した補助関数のファイルを**トランザクションの中で**適用して、そのあとの定義を読む。
 *
 * ポリシーの②と同じ手である —— 恒久的な変更は残さず、必ず rollback する。
 */
async function fetchGeneratedHelperDefs(client: Client): Promise<ReadonlyMap<string, string>> {
  await client.query('begin');
  try {
    for (const migration of Object.values(rlsHelperMigrations)) {
      await client.query(readFileSync(path.join(MIGRATIONS_DIR, migration), 'utf-8'));
    }
    return await fetchHelperDefs(client);
  } finally {
    await client.query('rollback');
  }
}

describe('RLS 補助関数の定義（生成 SQL ⇔ 実 DB。署名・属性・本体の全文）', () => {
  it('生成した RLS 補助関数が実 DB の関数定義と一致する（security definer / set search_path を含む）', async () => {
    const client = await connect();
    try {
      const actual = await fetchHelperDefs(client);
      const expected = await fetchGeneratedHelperDefs(client);
      const problems = Object.entries(rlsHelperMigrations).flatMap(([name, migration]) => {
        const got = actual.get(name);
        const want = expected.get(name);
        if (want === undefined) {
          return [`[不明] ${name}: 生成ファイル（${migration}）がこの名前の関数を作りません（宣言の role と関数名を確かめる）`];
        }
        if (got === undefined) {
          return [`[不足] ${name}: 補助関数が実 DB にありません（${migration} を当てる）`];
        }
        if (normalized(want) === normalized(got)) return [];
        return [
          `[相違] ${name}: 定義が生成物（${migration}）とずれています` +
            `\n  生成物: ${normalized(want)}\n  実 DB : ${normalized(got)}`,
        ];
      });

      expect(
        problems,
        `RLS 補助関数が生成物とずれています。正は roles.md のロールの宣言です:\n${problems.join('\n')}`,
      ).toEqual([]);
    } finally {
      await client.end();
    }
  });
});
