/**
 * 公開面の問い合わせ(`check:exposure`。`cli/check-exposure.ts`)を、**実 DB と実際のデータ API(ローカルのスタック)に当てる**統合テスト。
 *
 * 仕様: docs/rules/process/backend/specification/standards/surface-spec-writing.md(本番は deploy のたびに確かめる)/ enforcement-matrix D20
 *
 * ## なぜ要るのか
 *
 * 返事の読み方(406 の綴り・GraphQL の拡張が無いときの文面)は実物の綴りに依る。偽のサーバーのテストは「読み方が仕様どおりか」までしか言えない。
 * ここでは接続ロールの設定と拡張を実際に書き換え、**本物の CLI**(別プロセス)を、スタックの URL と公開の鍵(環境変数の名前で渡す)で回し、
 * 終了コードと印字を見る: 閉じた状態 → 0・手で開いた状態(public / GraphQL)→ 1・公開の鍵でない鍵 → 2。
 * 最後に、生成した公開面の節を実 DB に当てると 0 に戻ることを見る(節と問い合わせが同じ設定から出ていることの実測)。
 * 終わったら、見つけた状態(2 種類の設定の行・拡張・作ったスキーマと権限)へ戻す。
 */

import { spawn } from 'node:child_process';
import path from 'node:path';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { exposureSection } from '../../lib/sql/exposure-section.js';
import { SUPABASE_PLATFORM_PROFILE } from '../../lib/targets/supabase/platform-profile.js';
import { childEnv, TOOL_ROOT, TOOL_TREE, TSX } from '../helpers/run-tool-cli.js';

const CLI = path.join(TOOL_TREE, 'cli', 'check-exposure.ts');
/** 危ない状態が API に届くまで・閉じるまでの待ちの上限(API が前の状態の読み込みに失敗していると、再接続の間隔が最大 32 秒)。 */
const WAIT_MS = 60_000;

/**
 * 1 つの `it` の上限。**問い合わせの回数 × 待ちの上限**に、準備(拡張・設定の変更)の余裕を足す。
 * 既定の上限(30 秒)は待ちの上限 1 回分にも満たず、反映が遅い環境で待ちの途中で落ちる。
 */
function probeBudget(probes: number): number {
  return probes * WAIT_MS + 30_000;
}

interface SettingRows {
  readonly roleLevel: string | null;
  readonly databaseSpecific: string | null;
}

let admin: Client;
let apiUrl = '';
let apiKey = '';
let databaseName = '';
let originalSettings: SettingRows = { roleLevel: null, databaseSpecific: null };
let extensionWasPresent = false;
let createdSchema = false;
const grantedSchemaUsage: string[] = [];

function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') throw new Error(`${name} がありません(統合テストの土台が接続情報を配っていません)`);
  return value;
}

function exposureOf(): Extract<typeof SUPABASE_PLATFORM_PROFILE.surfaceExposure, { kind: 'sql-is-api' }> {
  if (SUPABASE_PLATFORM_PROFILE.surfaceExposure.kind !== 'sql-is-api') throw new Error('試験の前提: 公開面を外へ出す設定が要る');
  return SUPABASE_PLATFORM_PROFILE.surfaceExposure;
}

/** 接続ロールの設定(ロール全体 / この DB だけ)を書き換え、API に読み直させる。 */
async function setSchemas(roleLevel: string | null, databaseSpecific: string | null = null): Promise<void> {
  const { apiRole, schemasSetting, reloadStatements } = exposureOf();
  await admin.query(roleLevel === null ? `alter role ${apiRole} reset ${schemasSetting}` : `alter role ${apiRole} set ${schemasSetting} = '${roleLevel}'`);
  const scope = `alter role ${apiRole} in database ${databaseName}`;
  await admin.query(databaseSpecific === null ? `${scope} reset ${schemasSetting}` : `${scope} set ${schemasSetting} = '${databaseSpecific}'`);
  for (const statement of reloadStatements) await admin.query(statement);
}

async function currentSettings(): Promise<SettingRows> {
  const { apiRole, schemasSetting } = exposureOf();
  const result = await admin.query<{ setdatabase: number; setconfig: string[] }>(
    `select s.setdatabase::int as setdatabase, s.setconfig from pg_db_role_setting s join pg_roles r on r.oid = s.setrole
      where r.rolname = $1 and s.setdatabase in (0, (select oid from pg_database where datname = current_database()))`,
    [apiRole],
  );
  const valueOf = (scope: 'role' | 'database'): string | null => {
    const row = result.rows.find((candidate) => (scope === 'role') === (candidate.setdatabase === 0));
    const found = row?.setconfig.find((entry) => entry.startsWith(`${schemasSetting}=`));
    return found === undefined ? null : found.slice(schemasSetting.length + 1);
  };
  return { roleLevel: valueOf('role'), databaseSpecific: valueOf('database') };
}

async function extensionPresent(): Promise<boolean> {
  const result = await admin.query('select 1 from pg_extension where extname = any($1::text[])', [[...exposureOf().otherApiExtensions]]);
  return (result.rowCount ?? 0) > 0;
}

interface Run {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/** 本物の CLI を別プロセスで回す(URL と鍵は環境変数の名前で渡す)。 */
function probe(key: string = apiKey): Promise<Run> {
  return new Promise((resolve) => {
    const child = spawn(TSX, [CLI, '--root', TOOL_ROOT, '--url-env', 'PROBE_URL', '--key-env', 'PROBE_KEY', '--timeout-ms', '8000'], {
      cwd: TOOL_ROOT,
      env: { ...childEnv(), PROBE_URL: apiUrl, PROBE_KEY: key },
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += String(chunk)));
    child.stderr.on('data', (chunk: Buffer) => (stderr += String(chunk)));
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

/** 状態を切り替えた後の待ちが見る期待(終了コードと、その状態でだけ出る行。前の状態も満たす期待では、読み直し前の答えで待ちが終わってしまう)。 */
interface Expected {
  readonly status: number;
  /** 出力にこの行(の一部)が全て出ていること。 */
  readonly lines: readonly string[];
}

function satisfies(run: Run, expected: Expected): boolean {
  return run.status === expected.status && expected.lines.every((line) => run.stdout.includes(line));
}

/**
 * 期待の状態の出力(終了コードと、その段の状態を表す行)になるまで回す(上限つき)。
 * 状態を切り替えた直後は、API が読み直す前の答えが返りうる。**前の状態も満たす条件で待つと、読み直し前の答えで待ちが終わり、後の検査が競合する**ので、
 * 期待には必ず「この段の状態でだけ出る行」(出ているスキーマの行・GraphQL の判定の行)を入れる。
 */
async function probeUntil(expected: Expected): Promise<Run> {
  const deadline = Date.now() + WAIT_MS;
  let last = await probe();
  while (!satisfies(last, expected) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    last = await probe();
  }
  // 上限を過ぎても期待が成り立たなければ、ここで落とす(待ちの条件と合格の条件を同じにする。弱い検査へ進ませない)。出力は鍵と URL を含まない(CLI が伏せる)。
  if (!satisfies(last, expected)) {
    throw new Error(
      `待ちの上限(${WAIT_MS} ms)を過ぎても期待の状態になりませんでした。期待: 終了コード ${expected.status}、出力に ${JSON.stringify(expected.lines)}。` +
        `最後の答え: 終了コード ${String(last.status)}、出力 ${JSON.stringify(last.stdout)}、標準エラー ${JSON.stringify(last.stderr)}`,
    );
  }
  return last;
}

/** 署名を持たない、役だけを指定した JWT の形(鍵の確かめが要求の前に断ることを見るためだけに使う)。 */
function shapedJwt(role: string): string {
  const part = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ role })}.${Buffer.from('x').toString('base64url')}`;
}

beforeAll(async () => {
  apiUrl = required('SUPABASE_URL');
  apiKey = required('SUPABASE_ANON_KEY');
  admin = new Client({ connectionString: required('SUPABASE_DB_URL') });
  await admin.connect();

  databaseName = (await admin.query<{ name: string }>('select current_database() as name')).rows[0]?.name ?? '';
  originalSettings = await currentSettings();
  extensionWasPresent = await extensionPresent();

  createdSchema = (await admin.query("select 1 from pg_namespace where nspname = 'api'")).rowCount === 0;
  await admin.query('create schema if not exists api');
  for (const role of ['anon', 'authenticated', 'service_role']) {
    const had = (await admin.query<{ ok: boolean }>("select has_schema_privilege($1, 'api', 'usage') as ok", [role])).rows[0]?.ok === true;
    if (!had) grantedSchemaUsage.push(role);
  }
  await admin.query('grant usage on schema api to anon, authenticated, service_role');
  await admin.query('create extension if not exists pg_graphql');
});

afterAll(async () => {
  try {
    await setSchemas(originalSettings.roleLevel, originalSettings.databaseSpecific);
    if (extensionWasPresent) await admin.query('create extension if not exists pg_graphql');
    else await admin.query('drop extension if exists pg_graphql');
    for (const role of grantedSchemaUsage) await admin.query(`revoke usage on schema api from ${role}`);
    if (createdSchema) await admin.query('drop schema if exists api');
  } finally {
    await admin.end();
  }
});

describe('check:exposure(実 DB・実際の API)', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-EXPOSURE-003
  it('閉じた状態は 0、公開スキーマ以外が手で開けられると 1(public)、GraphQL が答えると 1、公開の鍵でない鍵は 2 で、生成した節を当てると 0 に戻る', async () => {
    await admin.query('create extension if not exists pg_graphql');

    // 閉じた状態(公開スキーマだけ)。
    await setSchemas('api');
    const closed = await probeUntil({ status: 0, lines: ['rest: ok (exposed: api)', 'check:exposure: passed'] });
    expect(closed.status, `${closed.stdout}${closed.stderr}`).toBe(0);
    expect(closed.stdout).toContain('rest: ok (exposed: api)');
    expect(closed.stdout).toContain('check:exposure: passed');

    // 手で開く: public。
    await setSchemas('api, public');
    const publicOpen = await probeUntil({ status: 1, lines: ['rest: found (extra: public)'] });
    expect(publicOpen.status, `${publicOpen.stdout}${publicOpen.stderr}`).toBe(1);
    expect(publicOpen.stdout).toContain('extra: public');

    // 手で開く: GraphQL の口(スキーマと拡張)。
    await setSchemas('api, graphql_public');
    const graphqlOpen = await probeUntil({ status: 1, lines: ['rest: found (extra: graphql_public)', 'graphql: served'] });
    expect(graphqlOpen.status, `${graphqlOpen.stdout}${graphqlOpen.stderr}`).toBe(1);
    expect(graphqlOpen.stdout).toContain('graphql: served');

    // 手で開く: この DB だけの行(ロール全体の設定より優先される)。
    await setSchemas('api', 'api, public');
    const rowOpen = await probeUntil({ status: 1, lines: ['rest: found (extra: public)', 'graphql: not served'] });
    expect(rowOpen.status, `${rowOpen.stdout}${rowOpen.stderr}`).toBe(1);
    expect(rowOpen.stdout).toContain('extra: public');
    expect(rowOpen.stdout).not.toContain('graphql_public');

    // 公開の鍵でない鍵は 2(要求の前に断る)。
    const refused = await probe(shapedJwt('service_role'));
    expect(refused.status).toBe(2);
    expect(refused.stdout + refused.stderr).not.toContain('service_role');

    // 生成した公開面の節を当てると閉じ、問い合わせが 0 に戻る。
    await admin.query(exposureSection(SUPABASE_PLATFORM_PROFILE).join('\n'));
    const afterSection = await probeUntil({ status: 0, lines: ['rest: ok (exposed: api)', 'check:exposure: passed'] });
    expect(afterSection.status, `${afterSection.stdout}${afterSection.stderr}`).toBe(0);
    expect((await currentSettings()).databaseSpecific).toBeNull();
  }, probeBudget(5));

  it('拡張が既に無く GraphQL のスキーマだけが出ている状態は、一覧の違反として 1 になる(GraphQL は答えない)', async () => {
    await admin.query('drop extension if exists pg_graphql');
    await setSchemas('api, graphql_public');
    const result = await probeUntil({ status: 1, lines: ['rest: found (extra: graphql_public)', 'graphql: not served (200 extension not enabled)'] });
    expect(result.status, `${result.stdout}${result.stderr}`).toBe(1);
    expect(result.stdout).toContain('extra: graphql_public');
    expect(result.stdout).toContain('graphql: not served');
  }, probeBudget(1));
});
