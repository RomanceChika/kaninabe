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

/** 取り直しが通る guard。 */
const GUARD_OK = (): Promise<void> => Promise.resolve();

describe('db reset の直後は、ロックを取り直してから入口(Kong)を起こし直して待つ', () => {

  it('guard → コンテナを引く → 再起動 → 応答を待つ、の順で進む', async () => {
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
      guard: () => {
        order.push('guard');
        return Promise.resolve();
      },
      docker: (args) => {
        order.push(`docker ${args.join(' ')}`);
        return docker.run(args);
      },
      options: { fetchImpl: impl, ...fakeClock() },
    });
    expect(result.ok).toBe(true);
    expect(order[0]).toBe('guard');
    expect(order[1]).toContain('docker ps -a --filter label=com.supabase.cli.project=demo --filter name=^/?supabase_kong_');
    expect(order[2]).toBe('docker restart kong-id');
    expect(order.slice(3).every((line) => line.startsWith('fetch '))).toBe(true);
  });

  it('ロックが取り直せなければ、docker を 1 回も呼ばず、待ちもせずに止まる', async () => {
    const docker = fakeDocker();
    let fetched = 0;
    const impl = (() => {
      fetched += 1;
      return Promise.resolve(new Response(null, { status: 200 }));
    }) as typeof fetch;
    await expect(
      readyAfterReset({
        apiUrl: 'http://local',
        apiKey: 'k',
        projectId: 'demo',
        guard: () => Promise.reject(new Error('別の実行が入り込みました')),
        docker: docker.run,
        options: { fetchImpl: impl, ...fakeClock() },
      }),
    ).rejects.toThrow('別の実行が入り込みました');
    expect(docker.calls).toEqual([]);
    expect(fetched).toBe(0);
  });

  it('Kong のコンテナが見つからなければ、待たずに理由つきで赤くなる', async () => {
    const result = await readyAfterReset({
      apiUrl: 'http://local',
      apiKey: 'k',
      projectId: 'demo',
      guard: GUARD_OK,
      docker: fakeDocker({ ids: {} }).run,
      options: { fetchImpl: (() => Promise.reject(new Error('must not be called'))) as typeof fetch, ...fakeClock() },
    });
    expect(result.ok).toBe(false);
    expect(result.problems.join('\n')).toContain('見つかりません');
    expect(result.problems.join('\n')).toContain('com.supabase.cli.project=demo');
  });

  it('Kong のコンテナが複数あれば、1 つに決められないと言って赤くなり、再起動しない', async () => {
    const docker = fakeDocker({ ids: { kong: ['a1', 'b2'] } });
    const result = await readyAfterReset({ apiUrl: 'http://local', apiKey: 'k', projectId: 'demo', guard: GUARD_OK, docker: docker.run, options: fakeClock() });
    expect(result.ok).toBe(false);
    expect(result.problems.join('\n')).toContain('2 個');
    expect(docker.calls.some((call) => call.startsWith('restart'))).toBe(false);
  });

  it('再起動が失敗しても、docker の出力は載せずに赤くなる', async () => {
    const result = await readyAfterReset({
      apiUrl: 'http://local',
      apiKey: 'k',
      projectId: 'demo',
      guard: GUARD_OK,
      docker: (args) => {
        if (args[0] === 'restart') throw new Error(`MARKER-${'restart-output'}`);
        return 'kong-id';
      },
      options: fakeClock(),
    });
    expect(result.ok).toBe(false);
    expect(result.problems.join('\n')).toContain('docker restart が失敗しました');
    expect(result.problems.join('\n')).not.toContain('MARKER');
  });

  it('project_id が読めなければ、再起動する相手が決められないと言って赤くなる', async () => {
    const docker = fakeDocker();
    const result = await readyAfterReset({ apiUrl: 'http://local', apiKey: 'k', projectId: null, guard: GUARD_OK, docker: docker.run, options: fakeClock() });
    expect(result.ok).toBe(false);
    expect(result.problems.join('\n')).toContain('project_id');
    expect(docker.calls).toEqual([]);
  });
});

describe('応答しなかったときの診断は、許可した項目だけを出す', () => {
  const state = '{{.State.Status}} exit={{.State.ExitCode}} restarts={{.RestartCount}} ip={{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}';
  /** log に埋めた目印(出力に現れてはならない)。鍵の字面は置かず、実行時に組む。 */
  const MARK = ['LOG', 'BODY', 'MARK'].join('-');

  async function failed(answers: Readonly<Record<string, string>>): Promise<string> {
    const impl = (() => Promise.resolve(new Response(null, { status: 502 }))) as typeof fetch;
    const result = await readyAfterReset({
      apiUrl: 'http://local',
      apiKey: 'k',
      projectId: 'demo',
      guard: GUARD_OK,
      docker: fakeDocker({ answers }).run,
      options: { fetchImpl: impl, ...fakeClock(), intervalMs: 1_000, timeoutMs: 3_000 },
    });
    expect(result.ok).toBe(false);
    return result.problems.join('\n');
  }

  it('状態の 4 項目・口ごとの応答 code・log を分類した件数が載り、log の本文は 1 文字も載らない', async () => {
    const text = await failed({
      [`inspect auth-id --format ${state}`]: 'running exit=0 restarts=1 ip=172.18.0.6',
      'logs --tail 200 auth-id': `{"msg":"GoTrue API started on: 0.0.0.0:9999 ${MARK}-a"}\n{"level":"error","msg":"${MARK}-b ${FAKE_JWT}"}`,
      'logs --tail 200 kong-id': `connect() failed (111: Connection refused) upstream ${MARK}-c\nConnection refused ${MARK}-d\nupstream timed out ${MARK}-e`,
    });
    expect(text).toContain('status=running exit=0 restarts=1 ip=172.18.0.6');
    expect(text).toContain('認証(GoTrue) が 502 を返しました');
    expect(text).toContain('起動完了の行 あり / error の行 1 行');
    expect(text).toContain('上流への connection refused 2 行 / timeout 1 行');
    expect(text).toContain('docker logs <コンテナ名>');
    expect(text).not.toContain(MARK);
    expect(text).not.toContain(FAKE_JWT);
  });

  it('状態の出力が許可した形でなければ、その中身は載せずに読めなかったと言う', async () => {
    const text = await failed({ [`inspect auth-id --format ${state}`]: `running exit=0 restarts=0 ip=1.2.3.4 ${MARK}`, 'logs --tail 200 auth-id': '', 'logs --tail 200 kong-id': '' });
    expect(text).toContain('認証のコンテナの状態: 読めませんでした');
    expect(text).toContain('起動完了の行 なし');
    expect(text).not.toContain(MARK);
  });
});
