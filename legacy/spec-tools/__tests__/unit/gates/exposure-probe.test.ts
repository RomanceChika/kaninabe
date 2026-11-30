/**
 * 公開面の問い合わせの判定と終了コード(`lib/gates/exposure-probe.ts`)のユニットテスト(偽の fetch で全部の返事の形を回す)。
 *
 * 規約網羅(surface-spec-writing.md §本番は deploy のたびに確かめる / TC-FW-EXPOSURE-004):
 *   - 終了コード: 出ているスキーマが宣言の集合と等しく・public を名指しても断られ・GraphQL が答えなければ 0
 *   - 余分(extra)も不足(missing)も 1。public が出ている・GraphQL が答えている も 1。両方あれば両方を印字する
 *   - 確かめられない(読めない形・401/403・5xx・3xx・時間切れ・ネットワークの失敗・鍵の種類)は 2。**読めた分の「違反」は 2 のときも印字する**
 *   - **読めない返事を 0 にしない**(どの組み合わせでも 0 は全部が読めて一致のときだけ)は `guarantees/exposure-probe-verdict.test.ts`(TC-FW-EXPOSURE-004)
 *   - URL の形(https・または loopback の http・userinfo なし・query なし・fragment なし)と、鍵の確かめ(要求の前)
 *   - 3xx は追わない(同じホストへの 1 本だけが送られ、別のホストへ行かない)
 *   - **鍵は、どの経路でも出力に出ない**(返事・エラーに鍵を埋めた場合を含む)
 */

import { describe, expect, it } from 'vitest';
import { runExposureProbe } from '../../../lib/gates/exposure-probe.js';
import type { ExposureProbeResult } from '../../../lib/gates/exposure-probe.js';
import { SUPABASE_EXPOSURE_ADAPTER } from '../../../lib/targets/supabase/exposure/adapter.js';

const KEY = 'sb_publishable_PLANTED_KEY_VALUE_123';
const URL_BASE = 'https://project.example.test';

const hint = (list: string): string => JSON.stringify({ code: 'PGRST106', details: null, hint: `Only the following schemas are exposed: ${list}`, message: 'Invalid schema: x' });

/** 返事 1 本(状態と本文)。 */
interface Reply {
  readonly status: number;
  readonly text: string;
}
/** 3 本の要求への答え(関数なら例外を投げうる)。 */
interface Script {
  readonly list: Reply | (() => never);
  readonly direct: Reply | (() => never);
  readonly graphql: Reply | (() => never);
}

const CLOSED: Script = {
  list: { status: 406, text: hint('api') },
  direct: { status: 406, text: hint('api') },
  graphql: { status: 406, text: hint('api') },
};

/** 偽の fetch(要求の中身で 3 本を見分ける)。送られた要求を記録する。 */
function fakeFetch(script: Script): { fetchImpl: typeof fetch; calls: { url: string; init: RequestInit | undefined }[] } {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetchImpl = ((input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    calls.push({ url, init });
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const pick = url.includes('/graphql/v1') ? script.graphql : headers['Accept-Profile'] === 'public' ? script.direct : script.list;
    if (typeof pick === 'function') return Promise.reject(pick());
    return Promise.resolve(new Response(pick.text, { status: pick.status }));
  }) as typeof fetch;
  return { fetchImpl, calls };
}

async function probe(script: Script, overrides: { key?: string; url?: string; expected?: readonly string[] } = {}): Promise<ExposureProbeResult & { calls: ReturnType<typeof fakeFetch>['calls'] }> {
  const { fetchImpl, calls } = fakeFetch(script);
  const result = await runExposureProbe({
    adapter: SUPABASE_EXPOSURE_ADAPTER,
    expectedSchemas: overrides.expected ?? ['api'],
    url: overrides.url ?? URL_BASE,
    key: overrides.key ?? KEY,
    timeoutMs: 1000,
    fetchImpl,
  });
  return { ...result, calls };
}

describe('終了コード 0 / 1 / 2', () => {
  it('一致(一覧 = 宣言・public は断られ・GraphQL は答えない)なら 0', async () => {
    const result = await probe(CLOSED);
    expect(result.exitCode).toBe(0);
    expect(result.lines).toContain('check:exposure: rest: ok (exposed: api)');
    expect(result.lines.at(-1)).toBe('check:exposure: passed');
  });

  it('余分なスキーマが出ていれば 1(extra を印字)', async () => {
    const result = await probe({ ...CLOSED, list: { status: 406, text: hint('api, public, graphql_public') } });
    expect(result.exitCode).toBe(1);
    expect(result.lines.join('\n')).toContain('extra: public, graphql_public');
  });

  it('宣言したスキーマが出ていなければ 1(missing を印字)', async () => {
    const result = await probe({ ...CLOSED, list: { status: 406, text: hint('other') } });
    expect(result.exitCode).toBe(1);
    expect(result.lines.join('\n')).toContain('missing: api');
    expect(result.lines.join('\n')).toContain('extra: other');
  });

  it('public を名指しして 200 なら 1(一覧が合っていても)', async () => {
    const result = await probe({ ...CLOSED, direct: { status: 200, text: '{"swagger":"2.0"}' } });
    expect(result.exitCode).toBe(1);
    expect(result.lines.join('\n')).toContain('public');
  });

  it('GraphQL が答えていれば 1', async () => {
    const result = await probe({ ...CLOSED, graphql: { status: 200, text: '{"data":{"__typename":"Query"}}' } });
    expect(result.exitCode).toBe(1);
    expect(result.lines.join('\n')).toContain('graphql: served (200)');
  });

  it('GraphQL の口が拡張の不在(固定の文面)・404 なら答えていない扱いで 0', async () => {
    expect((await probe({ ...CLOSED, graphql: { status: 200, text: '{"errors":[{"message":"pg_graphql extension is not enabled."}]}' } })).exitCode).toBe(0);
    expect((await probe({ ...CLOSED, graphql: { status: 404, text: '' } })).exitCode).toBe(0);
  });

  it('宣言した集合に public が入っていれば、public の名指しの問い合わせは送らない', async () => {
    const result = await probe(CLOSED, { expected: ['api', 'public'] });
    expect(result.calls.filter((call) => (call.init?.headers as Record<string, string>)['Accept-Profile'] === 'public')).toHaveLength(0);
    expect(result.exitCode).toBe(1);
  });

  it('読めない一覧(別の形の 406・200・5xx・JSON でない)は 2 で、決して 0 でない', async () => {
    for (const list of [
      { status: 200, text: '{}' },
      { status: 406, text: '{"code":"PGRST999"}' },
      { status: 500, text: 'oops' },
      { status: 503, text: '{"code":"PGRST002"}' },
      { status: 401, text: '{}' },
      { status: 403, text: '{}' },
      { status: 302, text: '' },
    ]) {
      const result = await probe({ ...CLOSED, list });
      expect(result.exitCode, JSON.stringify(list)).toBe(2);
    }
  });

  it('GraphQL が読めない(500・別の error の 200)なら 2', async () => {
    expect((await probe({ ...CLOSED, graphql: { status: 500, text: '' } })).exitCode).toBe(2);
    expect((await probe({ ...CLOSED, graphql: { status: 200, text: '{"data":null,"errors":[{"message":"limited"}]}' } })).exitCode).toBe(2);
  });

  it('名指しが読めなければ 2', async () => {
    expect((await probe({ ...CLOSED, direct: { status: 500, text: '' } })).exitCode).toBe(2);
  });

  it('1 つが違反で別の 1 つが読めなければ 2 で、読めた違反も印字する', async () => {
    const result = await probe({ ...CLOSED, list: { status: 406, text: hint('api, public') }, graphql: { status: 500, text: '' } });
    expect(result.exitCode).toBe(2);
    expect(result.lines.join('\n')).toContain('extra: public');
  });

  it('時間切れ・ネットワークの失敗は 2(理由は種類だけで、メッセージは出さない)', async () => {
    const timeout = (): never => {
      throw new DOMException('The operation was aborted due to timeout https://secret.invalid', 'TimeoutError');
    };
    const refused = (): never => {
      throw Object.assign(new TypeError('fetch failed https://secret.invalid'), { cause: { code: 'ECONNREFUSED' } });
    };
    for (const list of [timeout, refused]) {
      const result = await probe({ ...CLOSED, list });
      expect(result.exitCode).toBe(2);
      expect(result.lines.join('\n')).not.toContain('secret.invalid');
    }
    expect((await probe({ ...CLOSED, list: refused })).lines.join('\n')).toContain('ECONNREFUSED');
    expect((await probe({ ...CLOSED, list: timeout })).lines.join('\n')).toContain('timeout');
  });
});

describe('URL と鍵の確かめ(要求を 1 本も送らない)', () => {
  it('http の非 loopback・userinfo・query・fragment・解析できない値は 2', async () => {
    for (const url of ['http://project.example.test', 'https://user:placeholderpw@project.example', 'https://project.example.test/?a=1', 'https://project.example.test/#f', 'not a url', 'ftp://project.example.test']) {
      const result = await probe(CLOSED, { url });
      expect(result.exitCode, url).toBe(2);
      expect(result.calls, url).toHaveLength(0);
      expect(result.lines.join('\n')).not.toContain('placeholderpw');
    }
  });

  it('http は loopback(localhost・127.0.0.1・[::1])だけ許す', async () => {
    for (const url of ['http://localhost:54321', 'http://127.0.0.1:54321', 'http://[::1]:54321']) {
      expect((await probe(CLOSED, { url })).exitCode, url).toBe(0);
    }
  });

  it('公開の鍵でない鍵(秘密の鍵・役の違う JWT・空)は 2 で、要求を送らない', async () => {
    for (const key of ['sb_secret_abcdef', '', 'garbage']) {
      const result = await probe(CLOSED, { key });
      expect(result.exitCode, key).toBe(2);
      expect(result.calls, key).toHaveLength(0);
    }
  });

  it('改行などの制御文字を含む鍵は、要求の前に鍵の形として断る(2。ネットワークの失敗と書かない)', async () => {
    for (const key of ['sb_publishable_a\nb', 'sb_publishable_a\r\nX-Injected: 1', 'sb_publishable_a\u0000b']) {
      const result = await probe(CLOSED, { key });
      expect(result.exitCode).toBe(2);
      expect(result.calls).toHaveLength(0);
      expect(result.lines.join('\n')).toContain('the key has a character that cannot be sent');
      expect(result.lines.join('\n')).not.toContain('network error');
    }
  });

  it('違反(1)の助言は、DB の設定を直す方向だけを言い、ダッシュボードを直すとは言わない', async () => {
    const result = await probe({ ...CLOSED, list: { status: 406, text: hint('api, public') } });
    const verdict = result.lines.at(-1) ?? '';
    expect(verdict).toContain('reissued grants migration');
    expect(verdict).toContain('pre-config function');
    expect(verdict).not.toMatch(/dashboard/iu);
  });

  it('要求は鍵の見出しだけを送り、3xx は追わない(manual)', async () => {
    const result = await probe(CLOSED);
    expect(result.calls).toHaveLength(3);
    for (const call of result.calls) {
      expect(call.init?.redirect).toBe('manual');
      expect(Object.keys(call.init?.headers ?? {}).map((name) => name.toLowerCase())).not.toContain('authorization');
      expect(call.url.startsWith(`${URL_BASE}/`)).toBe(true);
    }
  });
});

describe('鍵は、どの経路でも出力に出ない', () => {
  it('返事の本文に鍵が埋まっていても、出力には出ない(読めた経路・読めない経路)', async () => {
    const planted = { status: 406, text: JSON.stringify({ code: 'PGRST106', hint: `Only the following schemas are exposed: api`, message: KEY }) };
    for (const script of [{ ...CLOSED, list: planted }, { ...CLOSED, list: { status: 500, text: KEY } }, { ...CLOSED, graphql: { status: 200, text: KEY } }]) {
      const result = await probe(script);
      expect(result.lines.join('\n')).not.toContain(KEY);
    }
  });

  it('例外のメッセージに鍵が埋まっていても出ない', async () => {
    const leaky = (): never => {
      throw new Error(`failed with ${KEY}`);
    };
    const result = await probe({ ...CLOSED, graphql: leaky });
    expect(result.exitCode).toBe(2);
    expect(result.lines.join('\n')).not.toContain(KEY);
  });

  it('スキーマの名前の位置に鍵が現れても、出力では塗りつぶされる(鍵の文字列は、どの行にも残らない)', async () => {
    const script = { ...CLOSED, list: { status: 406, text: hint(`api, ${KEY.toLowerCase()}`) } };
    const result = await probe(script, { key: KEY.toLowerCase() });
    expect(result.lines.join('\n').toLowerCase()).not.toContain(KEY.toLowerCase());
  });
});
