/**
 * 権限の migration の**公開面の閉世界の節**(`lib/sql/exposure-section.ts`)を、実 DB に当てて確かめる統合テスト(実 DB・実際の API)。
 *
 * 仕様: docs/rules/process/backend/specification/standards/surface-spec-writing.md(いまの後段では)/ enforcement-matrix D20
 *       生成器: legacy/spec-tools/lib/sql/exposure-section.ts(字面)・lib/targets/supabase/platform-profile.ts(値)
 *
 * ## なぜ要るのか
 *
 * 字面のテスト(`exposure-section.test.ts`)は「3 種の文が出る」までしか言えない。**DB が文を受け付けるか**(流す役が接続ロールの設定を
 * 書き換えられるか)と、**API が実際にその設定に従うか**(管理画面と設定ファイルより DB の設定が効くか・読み直しで答えが変わるか)は、
 * 実物でしか分からない。ここでは危ない状態(公開スキーマと GraphQL の口が外へ出ており、別の API の拡張が入っている)から始め、
 * 生成した節を当てた後に、カタログと API の答えの両方が閉じていることを見る。
 *
 * 流す SQL は生成器を設定の値から呼んで組み立てる(手で書いた SQL を確かめても、生成器の正しさは何も言えない)。
 * 終わったら、見つけた状態(接続ロールの設定と拡張の有無)へ戻す。
 */

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { exposureSection } from '../../lib/sql/exposure-section.js';
import { SUPABASE_PLATFORM_PROFILE } from '../../lib/targets/supabase/platform-profile.js';

/** データ API の応答を待つ上限(読み直しは 1 秒未満で効くのを測っているが、遅い機械でも落ちないよう余裕を持つ)。 */
const WAIT_MS = 10_000;

/** 危ない状態の公開スキーマ(プラットフォームの既定: 公開スキーマと GraphQL の口が外へ出ている)。 */
const OPEN_SCHEMAS = 'public, graphql_public';

/** 試験のために作るビュー(公開スキーマに置く。API のスキーマキャッシュに載ったかを見る目印)。 */
const PROBE_VIEW = 'kaninabe_exposure_probe';

/** 公開スキーマ以外の応答の見出し(PostgREST の新旧 2 つの綴りを受ける)。 */
interface SchemaAnswer {
  readonly status: number;
  readonly code: string | null;
  readonly schemas: readonly string[] | null;
}

let admin: Client;
let apiUrl: string;
let apiKey: string;
/** 見つけたときの接続ロールの設定(無ければ null)。 */
let originalSetting: string | null = null;
/** 見つけたときに別の API の拡張が入っていたか。 */
let extensionWasPresent = false;
let plainRoleUrl = '';

/** 環境変数を取り出す(無ければ土台の配線の誤りとして止める)。 */
function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') throw new Error(`${name} がありません(統合テストの土台が接続情報を配っていません)`);
  return value;
}

/** 公開面の節の設定の値(この試験は Supabase の後段の値を使う。公開面を外へ出す構成であることを確かめる)。 */
function exposureOf(platform = SUPABASE_PLATFORM_PROFILE): Extract<typeof SUPABASE_PLATFORM_PROFILE.surfaceExposure, { kind: 'sql-is-api' }> {
  if (platform.surfaceExposure.kind !== 'sql-is-api') throw new Error('試験の前提: 公開面を外へ出す設定が要る');
  return platform.surfaceExposure;
}

/** 接続ロールの設定を書き換えて、API に設定とスキーマのキャッシュを読み直させる(危ない状態を作る・戻すための手)。 */
async function setSchemas(value: string | null): Promise<void> {
  const { apiRole, schemasSetting, reloadStatements } = exposureOf();
  await admin.query(value === null ? `alter role ${apiRole} reset ${schemasSetting}` : `alter role ${apiRole} set ${schemasSetting} = '${value}'`);
  for (const statement of reloadStatements) await admin.query(statement);
}

/** 存在しないスキーマの指定への応答から、API が今出しているスキーマの集合を読む(PostgREST の新旧 2 つの綴り)。 */
async function schemaAnswer(): Promise<SchemaAnswer> {
  const response = await fetch(`${apiUrl}/rest/v1/`, { headers: { apikey: apiKey, 'Accept-Profile': 'kaninabe_exposure_probe_absent' } });
  const body: unknown = await response.json().catch(() => null);
  const record = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
  const text = [record['hint'], record['message']].filter((part): part is string => typeof part === 'string').join('\n');
  const listed = /(?:Only the following schemas are exposed|The schema must be one of the following): ([^\n]*)/u.exec(text)?.[1];
  return {
    status: response.status,
    code: typeof record['code'] === 'string' ? record['code'] : null,
    schemas: listed === undefined ? null : listed.split(', ').map((name) => name.trim()),
  };
}

/** API が出しているスキーマの集合が期待どおりになるまで待つ(上限つき)。 */
async function waitForSchemas(expected: readonly string[]): Promise<SchemaAnswer> {
  const deadline = Date.now() + WAIT_MS;
  let last = await schemaAnswer();
  while (JSON.stringify([...(last.schemas ?? [])].sort()) !== JSON.stringify([...expected].sort()) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    last = await schemaAnswer();
  }
  return last;
}

/** GraphQL の入口に、型名だけを聞く(データが返れば、表のデータを別の API で出している)。 */
async function graphqlServed(): Promise<{ readonly status: number; readonly served: boolean }> {
  const response = await fetch(`${apiUrl}/graphql/v1`, {
    method: 'POST',
    headers: { apikey: apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'query { __typename }' }),
  });
  const body: unknown = await response.json().catch(() => null);
  const data = typeof body === 'object' && body !== null ? (body as { data?: unknown }).data : undefined;
  const typename = typeof data === 'object' && data !== null ? (data as { __typename?: unknown }).__typename : undefined;
  return { status: response.status, served: typeof typename === 'string' };
}

/** GraphQL の答えが期待どおり(答える / 答えない)になるまで待つ(上限つき。読み直しのあとスキーマのキャッシュが新しくなるまでの間は 404 になりうる)。 */
async function waitForGraphql(served: boolean): Promise<boolean> {
  const deadline = Date.now() + WAIT_MS;
  let last = (await graphqlServed()).served;
  while (last !== served && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    last = (await graphqlServed()).served;
  }
  return last;
}

/** 公開スキーマを明示して試験のビューを読む(公開スキーマが答えるかを見る。応答の状態だけ返す)。 */
async function probeViewStatus(schema: string, expected: number): Promise<number> {
  const deadline = Date.now() + WAIT_MS;
  for (;;) {
    const response = await fetch(`${apiUrl}/rest/v1/${PROBE_VIEW}`, { headers: { apikey: apiKey, 'Accept-Profile': schema } });
    await response.arrayBuffer();
    if (response.status === expected || Date.now() >= deadline) return response.status;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/** 接続ロールの設定(`name=value` の並びから設定名の分)をカタログから読む。 */
async function currentSetting(): Promise<string | null> {
  const { apiRole, schemasSetting } = exposureOf();
  const result = await admin.query<{ rolconfig: string[] | null }>('select rolconfig from pg_roles where rolname = $1', [apiRole]);
  const found = (result.rows[0]?.rolconfig ?? []).find((entry) => entry.startsWith(`${schemasSetting}=`));
  return found === undefined ? null : found.slice(schemasSetting.length + 1);
}

/** 別の API の拡張が DB に入っているか(全部の名前を見る)。 */
async function extensionsPresent(): Promise<readonly string[]> {
  const result = await admin.query<{ extname: string }>('select extname from pg_extension where extname = any($1::text[]) order by 1', [[...exposureOf().otherApiExtensions]]);
  return result.rows.map((row) => row.extname);
}

beforeAll(async () => {
  apiUrl = required('SUPABASE_URL');
  apiKey = required('SUPABASE_ANON_KEY');
  admin = new Client({ connectionString: required('SUPABASE_DB_URL') });
  await admin.connect();

  originalSetting = await currentSetting();
  extensionWasPresent = (await extensionsPresent()).length > 0;

  // 危ない状態を作る: 別の API の拡張を入れ、公開スキーマと GraphQL の口を外へ出す。公開スキーマ(`api`)は無ければ作る。
  await admin.query('create schema if not exists api');
  await admin.query('grant usage on schema api to anon, authenticated, service_role');
  await admin.query('create extension if not exists pg_graphql');
  await setSchemas(OPEN_SCHEMAS);

  // 危ない状態が実際に成り立っていることを先に確かめる(成り立っていない試験は、閉じたことを何も言わない)。
  const opened = await waitForSchemas(['public', 'graphql_public']);
  expect(opened.schemas, `危ない状態を作れていません(API の答え: ${JSON.stringify(opened)})`).toEqual(expect.arrayContaining(['public', 'graphql_public']));
  expect(await extensionsPresent()).toEqual(['pg_graphql']);
  expect(await waitForGraphql(true), 'GraphQL が答えていません(試験の前提)').toBe(true);

  // API が危ない状態のスキーマキャッシュを読み込んだ**後に**、公開スキーマへ試験のビューを置く(移行がビューを作ったあとに節が流れる順と同じ。
  // 読み直しでスキーマのキャッシュが新しくならなければ、このビューは節のあとも答えない)。
  await admin.query(`create or replace view api.${PROBE_VIEW} as select 1 as x`);
  await admin.query(`grant select on api.${PROBE_VIEW} to anon`);

  // 流す役ではない一般のログイン役(設定を書き換える権限が無い役)。
  await admin.query("drop role if exists kaninabe_exposure_plain");
  await admin.query("create role kaninabe_exposure_plain login password 'plain'");
  const url = new URL(required('SUPABASE_DB_URL'));
  url.username = 'kaninabe_exposure_plain';
  url.password = 'plain';
  plainRoleUrl = url.toString();
});

afterAll(async () => {
  try {
    // 見つけた状態へ戻す(接続ロールの設定と、別の API の拡張)。
    await setSchemas(originalSetting);
    if (extensionWasPresent) await admin.query('create extension if not exists pg_graphql');
    await admin.query(`drop view if exists api.${PROBE_VIEW}`);
    await admin.query('drop role if exists kaninabe_exposure_plain');
  } finally {
    await admin.end();
  }
});

describe('公開面の閉世界の節(実 DB・実際の API)', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-EXPOSURE-002
  it('生成した公開面の節を実 DB に当てると、接続ロールの設定は公開スキーマだけになり、別の API の拡張は消え、API は公開スキーマ以外の指定を拒む', async () => {
    const sql = exposureSection(SUPABASE_PLATFORM_PROFILE).join('\n');
    expect(sql, '節が空では何も確かめられない').not.toBe('');

    // 2 度流す(冪等: 同じ状態へ寄り、2 度目は拡張が無くても止まらない)。
    await admin.query(sql);
    await admin.query(sql);

    // カタログ: 拡張は無く、接続ロールの設定は公開スキーマ 1 つだけ。
    expect(await extensionsPresent()).toEqual([]);
    expect(await currentSetting()).toBe(SUPABASE_PLATFORM_PROFILE.exposedSchema);

    // API の答え: 出ているスキーマの集合は公開スキーマだけ。
    const answered = await waitForSchemas([SUPABASE_PLATFORM_PROFILE.exposedSchema]);
    expect(answered).toEqual({ status: 406, code: 'PGRST106', schemas: [SUPABASE_PLATFORM_PROFILE.exposedSchema] });

    // 公開スキーマ以外を明示して読むと拒まれ、公開スキーマは答える(読み直しでスキーマのキャッシュも新しくなる。新しくなるまでの間は 404 になりうるので、上限つきで待つ)。
    expect(await probeViewStatus('public', 406)).toBe(406);
    expect(await probeViewStatus('graphql_public', 406)).toBe(406);
    expect(await probeViewStatus(SUPABASE_PLATFORM_PROFILE.exposedSchema, 200)).toBe(200);

    // GraphQL: 表のデータを返さない(拡張が無い。口が残っていても、データは返らない)。
    expect(await waitForGraphql(false)).toBe(false);
  });

  it('別の API の拡張が既に無い DB でも、節は設定を公開スキーマだけにし、読み直しで公開スキーマの物が答える(拡張の削除という DDL が読み直しを起こさない場合)', async () => {
    // 拡張の削除は DDL で、プラットフォームによってはそれだけで API が読み直す。拡張が無いと、その助けが無い(読み直しの文が効くかだけが見える)。
    await admin.query('drop extension if exists pg_graphql');
    await setSchemas(OPEN_SCHEMAS);
    await waitForSchemas(['public', 'graphql_public']);
    await admin.query(`drop view if exists api.${PROBE_VIEW}`);
    await admin.query(`create view api.${PROBE_VIEW} as select 2 as x`);
    await admin.query(`grant select on api.${PROBE_VIEW} to anon`);
    // API が危ない状態のキャッシュのまま落ち着く間を置く(直後の読み直しがビューの作成と同じ瞬間に起きると、読み直しの文の効きが見えない)。
    await new Promise((resolve) => setTimeout(resolve, 2000));

    await admin.query(exposureSection(SUPABASE_PLATFORM_PROFILE).join('\n'));

    expect(await currentSetting()).toBe(SUPABASE_PLATFORM_PROFILE.exposedSchema);
    expect(await waitForSchemas([SUPABASE_PLATFORM_PROFILE.exposedSchema])).toMatchObject({ status: 406, code: 'PGRST106' });
    expect(await probeViewStatus('public', 406)).toBe(406);
    expect(await probeViewStatus(SUPABASE_PLATFORM_PROFILE.exposedSchema, 200)).toBe(200);
  });

  it('設定を書き換えられない役が流すと止まる(例外を握りつぶさず、何も変えない)', async () => {
    // 前の試験で閉じた状態になっているので、先に危ない状態へ戻す。
    await admin.query('create extension if not exists pg_graphql');
    await setSchemas(OPEN_SCHEMAS);
    const plain = new Client({ connectionString: plainRoleUrl });
    await plain.connect();
    try {
      const sql = exposureSection(SUPABASE_PLATFORM_PROFILE).join('\n');
      await expect(plain.query(sql)).rejects.toThrow();
      // 設定の書き換えの文は、それだけでも拒まれる(予約されたロールは管理者しか変えられない)。
      const { apiRole, schemasSetting } = exposureOf();
      await expect(plain.query(`alter role ${apiRole} set ${schemasSetting} = 'api'`)).rejects.toThrow(/reserved role|superuser|permission denied/iu);
    } finally {
      await plain.end();
    }
    expect(await currentSetting(), '止まった節が設定を変えている').toBe(OPEN_SCHEMAS);
    expect(await extensionsPresent(), '止まった節が拡張を外している').toEqual(['pg_graphql']);
  });

  it('接続ロールが無い DB では止まり、拡張も外れない(存在ガードも例外の処理も無い。止まらずに緑で通る道を作らない)', async () => {
    const missing = {
      ...SUPABASE_PLATFORM_PROFILE,
      surfaceExposure: { ...exposureOf(), apiRole: 'kaninabe_exposure_absent_role' },
    };
    const sql = exposureSection(missing).join('\n');
    await expect(admin.query(sql)).rejects.toThrow(/role "kaninabe_exposure_absent_role" does not exist/u);
    // 1 本の問い合わせは 1 つのトランザクションなので、先頭の拡張の削除も巻き戻っている。
    expect(await extensionsPresent()).toEqual(['pg_graphql']);
  });
});
