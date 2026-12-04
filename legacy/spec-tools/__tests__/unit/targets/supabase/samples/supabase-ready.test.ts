/**
 * `supabase db reset` の直後に**surface が応答するまで待つ**ところの単体テスト
 * (`@kaninabe/runtime/testing/local/supabase-ready.mts`。統合テストの globalSetup と 4 題材の通し実行が共有する)。
 *
 * ここが見るのは 3 つである。
 *   1. **遅れて上がる口を待てること** —— 1 回目に落ちて 2 回目に 200 を返す口で緑になる。
 *   2. **上限を超えたら、どの口が応答しなかったかを報告すること** —— 黙って進むと、後段が
 *      Kong の 502(`An invalid response was received from the upstream server`)で落ち、
 *      テストの中身をいくら読んでも原因に辿り着かない(CI の `samples-db` が実際にそうなった)。
 *   3. **REST が応答していても認証が応答していなければ待つこと** —— この穴はまさに
 *      「REST は上がっているのに GoTrue が上がっていない」時間帯で起きる。
 *
 * 時計も `fetch` も引数で受ける口なので、実 DB もコンテナも要らない。
 */

import { describe, expect, it } from 'vitest';
import {
  describeWait,
  localServiceProbes,
  readyAfterReset,
  redactSecrets,
  waitForServices,
  type ServiceProbe,
} from '@kaninabe/runtime/testing/local/supabase-ready';

/** 叩く口 2 つ(名前だけで区別できれば足りる)。 */
const PROBES: readonly ServiceProbe[] = [
  { name: 'REST', url: 'http://local/rest/v1/' },
  { name: '認証', url: 'http://local/auth/v1/health' },
];

/** 呼ばれた順に答えを返す `fetch`(url → 返す status の並び)。 */
function scriptedFetch(script: Readonly<Record<string, readonly number[]>>): {
  readonly impl: typeof fetch;
  readonly calls: string[];
} {
  const calls: string[] = [];
  const counts = new Map<string, number>();
  const impl = ((input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    calls.push(url);
    const seen = counts.get(url) ?? 0;
    counts.set(url, seen + 1);
    const statuses = script[url] ?? [200];
    const status = statuses[Math.min(seen, statuses.length - 1)] ?? 200;
    return Promise.resolve(new Response(null, { status }));
  }) as typeof fetch;
  return { impl, calls };
}

/** 時間を進める偽の時計(待つたびに進む)。 */
function fakeClock(): { readonly now: () => number; readonly sleep: (ms: number) => Promise<void> } {
  let current = 0;
  return {
    now: () => current,
    sleep: (ms: number) => {
      current += ms;
      return Promise.resolve();
    },
  };
}

describe('ローカル Supabase の面が応答するまで待つ', () => {
  it('遅れて上がる口は待って緑になる(2 回目で 200)', async () => {
    const { impl } = scriptedFetch({ 'http://local/auth/v1/health': [503, 200] });
    const clock = fakeClock();
    const result = await waitForServices({
      probes: PROBES,
      apiKey: 'test-key',
      options: { fetchImpl: impl, now: clock.now, sleep: clock.sleep, intervalMs: 1_000 },
    });
    expect(result.ok).toBe(true);
    expect(result.problems).toEqual([]);
    // 1 回目に落ちたぶんだけ待っている(待ちが 0 秒なら「待ち合わせをしていない」と同じ)。
    expect(result.waitedMs).toBe(1_000);
  });

  it('REST が応答していても認証が応答していなければ待つ', async () => {
    const { impl, calls } = scriptedFetch({ 'http://local/auth/v1/health': [502, 502, 200] });
    const clock = fakeClock();
    const result = await waitForServices({
      probes: PROBES,
      apiKey: 'test-key',
      options: { fetchImpl: impl, now: clock.now, sleep: clock.sleep, intervalMs: 500 },
    });
    expect(result.ok).toBe(true);
    expect(result.waitedMs).toBe(1_000);
    expect(calls.filter((url) => url.endsWith('/auth/v1/health'))).toHaveLength(3);
  });

  it('上限を超えたら、どの口が応答しなかったかを報告して赤くなる', async () => {
    const { impl } = scriptedFetch({ 'http://local/auth/v1/health': [502] });
    const clock = fakeClock();
    const result = await waitForServices({
      probes: PROBES,
      apiKey: 'test-key',
      options: { fetchImpl: impl, now: clock.now, sleep: clock.sleep, intervalMs: 1_000, timeoutMs: 3_000 },
    });
    expect(result.ok).toBe(false);
    expect(result.waitedMs).toBe(3_000);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain('認証');
    expect(result.problems[0]).toContain('502');
    const lines = describeWait(result, 3_000);
    expect(lines[0]).toContain('3 秒以内に応答しませんでした');
    expect(lines.join('\n')).toContain('認証');
  });

  it('繋がらない口は例外の理由をそのまま診断に載せる', async () => {
    const impl = ((): Promise<Response> => Promise.reject(new Error('ECONNREFUSED'))) as typeof fetch;
    const clock = fakeClock();
    const result = await waitForServices({
      probes: [{ name: 'REST', url: 'http://local/rest/v1/' }],
      apiKey: 'test-key',
      options: { fetchImpl: impl, now: clock.now, sleep: clock.sleep, intervalMs: 1_000, timeoutMs: 0 },
    });
    expect(result.ok).toBe(false);
    expect(result.problems[0]).toContain('ECONNREFUSED');
  });

  it('叩く口は REST と認証の 2 つで、末尾のスラッシュは重ねない', () => {
    expect(localServiceProbes('http://local/')).toEqual([
      { name: 'REST(PostgREST)', url: 'http://local/rest/v1/' },
      { name: '認証(GoTrue)', url: 'http://local/auth/v1/health' },
    ]);
  });
});

/** 鍵の形をした偽の値。リポジトリに鍵の字面を置かない(秘密の検査に掛かる)ので、実行時に組む。 */
const FAKE_JWT = ['eyJ' + 'hbGciOiJIUzI1NiJ9', 'eyJyb2xlIjoiYW5vbiJ9', 'c2lnbmF0dXJl'].join('.');
const SECRET_VALUE = ['hunter', '2'].join('');
const SECRET_ASSIGNMENT = `GOTRUE_JWT_${'SEC' + 'RET'}=${SECRET_VALUE}`;

/** docker の偽物: `ps` は service 名から決めた ID を返し、それ以外は用意した答えを返す。呼び出しを記録する。 */
function fakeDocker(
  options: { readonly ids?: Readonly<Record<string, readonly string[]>>; readonly answers?: Readonly<Record<string, string>> } = {},
): { readonly run: (args: readonly string[]) => string; readonly calls: string[] } {
  const calls: string[] = [];
  const ids = options.ids ?? { kong: ['kong-id'], auth: ['auth-id'] };
  const run = (args: readonly string[]): string => {
    calls.push(args.join(' '));
    if (args[0] === 'ps') {
      const service = /supabase_(\w+)_/u.exec(args.join(' '))?.[1] ?? '';
      return (ids[service] ?? []).join('\n');
    }
    return options.answers?.[args.join(' ')] ?? '';
  };
  return { run, calls };
}

describe('db reset の直後は入口(Kong)を起こし直してから待つ', () => {
  const FAST = { intervalMs: 1_000, timeoutMs: 3_000 } as const;

  it('Kong のコンテナは project の label と service の名前で引き、待つ前に再起動する', async () => {
    const docker = fakeDocker();
    const order: string[] = [];
    const impl = ((input: RequestInfo | URL): Promise<Response> => {
      order.push(`fetch ${String(input)}`);
      return Promise.resolve(new Response(null, { status: 200 }));
    }) as typeof fetch;
    const result = await readyAfterReset({
      apiUrl: 'http://local',
      apiKey: 'k',
      projectId: 'demo',
      docker: (args) => {
        order.push(`docker ${args.join(' ')}`);
        return docker.run(args);
      },
      options: { fetchImpl: impl, ...fakeClock() },
    });
    expect(result.ok).toBe(true);
    expect(order[0]).toContain('docker ps -a --filter label=com.supabase.cli.project=demo --filter name=^/?supabase_kong_');
    expect(order[1]).toBe('docker restart kong-id');
    expect(order.slice(2).every((line) => line.startsWith('fetch '))).toBe(true);
  });

  it('Kong のコンテナが見つからなければ、待たずに理由つきで赤くなる', async () => {
    const result = await readyAfterReset({
      apiUrl: 'http://local',
      apiKey: 'k',
      projectId: 'demo',
      docker: fakeDocker({ ids: {} }).run,
      options: { fetchImpl: (() => Promise.reject(new Error('must not be called'))) as typeof fetch, ...fakeClock() },
    });
    expect(result.ok).toBe(false);
    expect(result.problems.join('\n')).toContain('見つかりません');
    expect(result.problems.join('\n')).toContain('com.supabase.cli.project=demo');
  });

  it('Kong のコンテナが複数あれば、1 つに決められないと言って赤くなり、再起動しない', async () => {
    const docker = fakeDocker({ ids: { kong: ['a1', 'b2'] } });
    const result = await readyAfterReset({ apiUrl: 'http://local', apiKey: 'k', projectId: 'demo', docker: docker.run, options: fakeClock() });
    expect(result.ok).toBe(false);
    expect(result.problems.join('\n')).toContain('2 個');
    expect(docker.calls.some((call) => call.startsWith('restart'))).toBe(false);
  });

  it('再起動そのものが失敗すれば、その理由つきで赤くなる', async () => {
    const result = await readyAfterReset({
      apiUrl: 'http://local',
      apiKey: 'k',
      projectId: 'demo',
      docker: (args) => {
        if (args[0] === 'restart') throw new Error('Cannot restart container');
        return 'kong-id';
      },
      options: fakeClock(),
    });
    expect(result.ok).toBe(false);
    expect(result.problems.join('\n')).toContain('Cannot restart container');
  });

  it('project_id が読めなければ、再起動する相手が決められないと言って赤くなる', async () => {
    const docker = fakeDocker();
    const result = await readyAfterReset({ apiUrl: 'http://local', apiKey: 'k', projectId: null, docker: docker.run, options: fakeClock() });
    expect(result.ok).toBe(false);
    expect(result.problems.join('\n')).toContain('project_id');
    expect(docker.calls).toEqual([]);
  });

  it('応答しなかったときの診断に、認証のコンテナの状態と認証・Kong の log の末尾を載せ、鍵は伏せる', async () => {
    const state = '{{.State.Status}} exit={{.State.ExitCode}} restarts={{.RestartCount}} ip={{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}';
    const docker = fakeDocker({
      answers: {
        [`inspect auth-id --format ${state}`]: 'running exit=0 restarts=0 ip=172.18.0.6',
        'logs --tail 20 auth-id': `GoTrue API started\n${SECRET_ASSIGNMENT} token ${FAKE_JWT}`,
        'logs --tail 5 kong-id': 'connect() failed (111: Connection refused) while connecting to upstream http://172.18.0.7:9999/health',
      },
    });
    const impl = (() => Promise.resolve(new Response(null, { status: 502 }))) as typeof fetch;
    const result = await readyAfterReset({ apiUrl: 'http://local', apiKey: 'k', projectId: 'demo', docker: docker.run, options: { fetchImpl: impl, ...fakeClock(), ...FAST } });
    expect(result.ok).toBe(false);
    const text = result.problems.join('\n');
    expect(text).toContain('running exit=0 restarts=0 ip=172.18.0.6');
    expect(text).toContain('GoTrue API started');
    expect(text).toContain('Connection refused');
    expect(text).not.toContain(SECRET_VALUE);
    expect(text).not.toContain(FAKE_JWT);
  });
});

describe('診断の伏せ字', () => {
  /** 鍵の字面をリポジトリに置かないため、値は実行時に組む。 */
  const pw = ['p4', 'ss'].join('');
  const long = 'Ab1'.repeat(14);
  const cases: ReadonlyArray<readonly [string, string, string]> = [
    ['URL の userinfo', `connect postgresql://postgres:${pw}@db:5432/postgres failed`, pw],
    ['環境変数の形の URL', `DATABASE_URL=postgres://u:${pw}@h/db`, pw],
    ['sb_secret の key', `key sb_${'secret'}_${long}`, long],
    ['sb_publishable の key', `key sb_${'publishable'}_${long}`, long],
    ['Authorization の Bearer', `Authorization: Bearer ${pw}x`, `${pw}x`],
    ['Bearer だけ', `got Bearer ${pw}x here`, `${pw}x`],
    ['apikey の値(代入でない)', `apikey ${pw}x sent`, `${pw}x`],
    ['2 部分しかない JWT 風', `jwt ${FAKE_JWT.split('.').slice(0, 2).join('.')} end`, FAKE_JWT.split('.')[1] ?? ''],
    ['空白を含む引用値', `password = "with ${pw} space"`, `${pw} space`],
    ['シングルクォートの値', `token: 'a ${pw} b'`, pw],
    ['名前を含む JSON の値', `{"client_secret":"${pw} two"}`, pw],
    ['未知の形の長い token', `x ${long}${long} y`, long],
    ['3 部分の JWT', `t ${FAKE_JWT} t`, FAKE_JWT],
  ];

  it.each(cases)('%s は残らない', (_name, line, leaked) => {
    expect(redactSecrets(line)).not.toContain(leaked);
    expect(redactSecrets(line)).toContain('[伏せ字]');
  });

  it('診断に要る文は残す(小文字の長い識別子・時刻・IP・状態)', () => {
    const line = 'time 2026-12-04T14:14:59Z templatemailer_reloader_template_update running exit=0 ip=172.18.0.6 Connection refused';
    expect(redactSecrets(line)).toBe(line);
  });

  it('代入は名前を残して値だけ伏せる', () => {
    expect(redactSecrets('GOTRUE_JWT_SECRET=abc API_KEY: def "password":"xyz" ok=1')).toBe('GOTRUE_JWT_SECRET=[伏せ字] API_KEY=[伏せ字] "password"=[伏せ字] ok=1');
  });
});
