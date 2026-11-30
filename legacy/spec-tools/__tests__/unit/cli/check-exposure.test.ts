/**
 * `check:exposure` の CLI(`cli/check-exposure.ts`)を**別プロセスで**動かすテスト。相手は同じプロセスの `node:http` の偽のサーバー(ネットワークは使わない)。
 *
 * 規約網羅(surface-spec-writing.md §本番は deploy のたびに確かめる / TC-FW-EXPOSURE-004):
 *   - サーバーの振る舞いごとの終了コード: 一致 0・余分 1・GraphQL が答える 1・読めない返事 2
 *   - 時間切れ(答えないサーバー)・接続の拒否は 2
 *   - **別のホストへの 3xx は追わない**(2。もう一方のサーバーに要求が 1 本も届かない)
 *   - `--url-env` / `--key-env` が無い・指す変数が未設定は 2。http の非 loopback・userinfo つきの URL は 2
 *   - どの経路でも、鍵の文字列は標準出力にも標準エラーにも出ない(サーバーが鍵をそのまま返しても)
 *
 * 子の CLI は同期で待たない(同じプロセスのサーバーが答えられなくなるため)。
 */

import { spawn } from 'node:child_process';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { childEnv, TOOL_ROOT, TSX, TOOL_TREE } from '../../helpers/run-tool-cli.js';

const CLI = path.join(TOOL_TREE, 'cli', 'check-exposure.ts');
const KEY = 'sb_publishable_CLI_PLANTED_KEY_456';
const hint = (list: string): string => JSON.stringify({ code: 'PGRST106', hint: `Only the following schemas are exposed: ${list}`, message: 'Invalid schema: x' });

type Handler = (request: http.IncomingMessage, response: http.ServerResponse) => void;
const servers: http.Server[] = [];

/** 偽のサーバーを起こし、その URL を返す。 */
async function serve(handler: Handler): Promise<string> {
  const server = http.createServer(handler);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()); })));
});

/** 閉じた状態を答える(一覧・名指し・GraphQL)。 */
const closed: Handler = (_request, response) => {
  response.writeHead(406, { 'Content-Type': 'application/json' }).end(hint('api'));
};

interface Run {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/** CLI を非同期の子プロセスで回す(URL と鍵は環境変数の名前で渡す)。 */
function run(args: readonly string[], env: Record<string, string>, timeoutMs = 60_000): Promise<Run> {
  return new Promise((resolve) => {
    const child = spawn(TSX, [CLI, '--root', TOOL_ROOT, ...args], { cwd: TOOL_ROOT, env: { ...childEnv(), ...env } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += String(chunk)));
    child.stderr.on('data', (chunk: Buffer) => (stderr += String(chunk)));
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

const ARGS = ['--url-env', 'PROBE_URL', '--key-env', 'PROBE_KEY'];

/** 鍵が出力のどこにも無いことを見る。 */
function expectNoKey(result: Run): void {
  expect(result.stdout).not.toContain(KEY);
  expect(result.stderr).not.toContain(KEY);
}

describe('check:exposure(CLI)', () => {
  it('閉じた状態なら 0(passed)', async () => {
    const url = await serve(closed);
    const result = await run(ARGS, { PROBE_URL: url, PROBE_KEY: KEY });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('check:exposure: passed');
    expectNoKey(result);
  });

  it('余分なスキーマが出ていれば 1', async () => {
    const url = await serve((request, response) => {
      const open = request.headers['accept-profile'] === 'kaninabe_exposure_probe_absent';
      response.writeHead(406).end(hint(open ? 'api, public' : 'api'));
    });
    const result = await run(ARGS, { PROBE_URL: url, PROBE_KEY: KEY });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('extra: public');
    expectNoKey(result);
  });

  it('GraphQL が答えていれば 1', async () => {
    const url = await serve((request, response) => {
      if (request.url?.startsWith('/graphql/v1')) response.writeHead(200).end('{"data":{"__typename":"Query"}}');
      else response.writeHead(406).end(hint('api'));
    });
    const result = await run(ARGS, { PROBE_URL: url, PROBE_KEY: KEY });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('graphql: served');
  });

  it('読めない返事(鍵をそのまま返す本文を含む)は 2 で、鍵は出力に出ない', async () => {
    const url = await serve((_request, response) => response.writeHead(500).end(`boom ${KEY}`));
    const result = await run(ARGS, { PROBE_URL: url, PROBE_KEY: KEY });
    expect(result.status).toBe(2);
    expectNoKey(result);
  });

  it('答えないサーバーは --timeout-ms のあとで 2', async () => {
    const url = await serve(() => undefined);
    const result = await run([...ARGS, '--timeout-ms', '500'], { PROBE_URL: url, PROBE_KEY: KEY });
    expect(result.status).toBe(2);
    expect(result.stdout).toContain('timeout');
    expectNoKey(result);
  });

  it('接続を拒むサーバー(閉じたポート)は 2', async () => {
    const url = await serve(closed);
    const [server] = servers.splice(0);
    await new Promise<void>((resolve) => server!.close(() => resolve()));
    const result = await run(ARGS, { PROBE_URL: url, PROBE_KEY: KEY });
    expect(result.status).toBe(2);
    expectNoKey(result);
  });

  it('別のホストへの 302 は追わず 2(もう一方のサーバーに 1 本も届かない)', async () => {
    let reached = 0;
    const other = await serve((_request, response) => {
      reached += 1;
      response.writeHead(406).end(hint('api'));
    });
    const url = await serve((_request, response) => response.writeHead(302, { Location: `${other}/rest/v1/` }).end());
    const result = await run(ARGS, { PROBE_URL: url, PROBE_KEY: KEY });
    expect(result.status).toBe(2);
    expect(reached).toBe(0);
  });

  it('--url-env / --key-env が無い・指す変数が未設定なら 2', async () => {
    expect((await run(['--key-env', 'PROBE_KEY'], { PROBE_KEY: KEY })).status).toBe(2);
    expect((await run(['--url-env', 'PROBE_URL'], { PROBE_URL: 'http://127.0.0.1:1' })).status).toBe(2);
    const unset = await run(ARGS, { PROBE_URL: 'http://127.0.0.1:1' });
    expect(unset.status).toBe(2);
    expectNoKey(unset);
  });

  it('http の非 loopback と userinfo つきの URL は 2 で、要求を送らない・URL の資格を出さない', async () => {
    for (const url of ['http://project.example', 'https://user:placeholderpw@project.example']) {
      const result = await run(ARGS, { PROBE_URL: url, PROBE_KEY: KEY });
      expect(result.status, url).toBe(2);
      expect(result.stdout + result.stderr).not.toContain('placeholderpw');
      expectNoKey(result);
    }
  });

  it('公開の鍵でない鍵(秘密の鍵)は 2 で、サーバーに 1 本も送らず、鍵を出さない', async () => {
    let reached = 0;
    const url = await serve((_request, response) => {
      reached += 1;
      response.writeHead(406).end(hint('api'));
    });
    const secret = 'sb_secret_CLI_SECRET_VALUE_789';
    const result = await run(ARGS, { PROBE_URL: url, PROBE_KEY: secret });
    expect(result.status).toBe(2);
    expect(reached).toBe(0);
    expect(result.stdout + result.stderr).not.toContain('CLI_SECRET_VALUE_789');
  });
});
