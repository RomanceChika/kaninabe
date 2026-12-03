/**
 * Server Action を実物のまま呼ぶための Next.js の要求の文脈(`@kaninabe/runtime/testing/http/next-request-context`)のテスト(保証 `fw_next_request_context`)。
 *
 * インストールされている Next(`next/headers` と `next/navigation` の実物)の上で、契約の 4 点を固定する。Next を上げて内部が変わったときは、
 * 製品のテストより先にここが赤くなる。
 *   1. cookie は文脈の中で読め、外では読めない(001)
 *   2. `cookies().set` / `delete` が、属性つきで呼んだ順に記録される(002)
 *   3. `redirect()` は投げずに行き先の値として返る。redirect でない例外はそのまま出る(003)
 *   4. 有料の口の関門の観測(`observeGate`)も同じ入口を通り、口の転送を名指す(004・006)
 *   (内部が無いときの名指しの失敗は 005 = `next-request-context-missing.test.ts`)
 */

import { readFileSync } from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, expectTypeOf, it } from 'vitest';
import { runInNextRequestContext, type CapturedCookie } from '@kaninabe/runtime/testing/http/next-request-context';
import { installFakeBackend, observeGate } from '@kaninabe/runtime/testing/http/paid-gate';

beforeAll(() => {
  (globalThis as { AsyncLocalStorage?: typeof AsyncLocalStorage }).AsyncLocalStorage ??= AsyncLocalStorage;
});

/** Next の公開の口(文脈の中でだけ動く)。型は持たないので使う形だけを書く。 */
async function nextHeaders(): Promise<{
  cookies: () => Promise<{ get(name: string): { value: string } | undefined; set(...args: unknown[]): unknown; delete(...args: unknown[]): unknown }>;
  headers: () => Promise<{ get(name: string): string | null }>;
}> {
  const specifier = 'next/headers';
  return (await import(/* @vite-ignore */ specifier)) as Awaited<ReturnType<typeof nextHeaders>>;
}

/** `redirect()`(`next/navigation`)。 */
async function nextRedirect(): Promise<(url: string) => never> {
  const specifier = 'next/navigation';
  return ((await import(/* @vite-ignore */ specifier)) as { redirect: (url: string) => never }).redirect;
}

describe('要求の文脈', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-REQCTX-001
  it('cookie と足したヘッダは文脈の中で読め、文脈の外では読めない', async () => {
    const { cookies, headers } = await nextHeaders();
    const inside = await runInNextRequestContext({ cookieHeader: 'a=1; b=two', headers: { 'x-probe': 'p' } }, async () => ({
      a: (await cookies()).get('a')?.value,
      b: (await cookies()).get('b')?.value,
      probe: (await headers()).get('x-probe'),
    }));
    const empty = await runInNextRequestContext({ cookieHeader: '' }, async () => (await cookies()).get('a')?.value ?? null);

    expect(inside.value).toEqual({ a: '1', b: 'two', probe: 'p' });
    expect(empty.value).toBeNull();
    await expect((async () => cookies())()).rejects.toThrow();
  });

  // @spec framework-guarantee-catalog @tc TC-FW-REQCTX-002
  it('cookies().set と delete は、属性つきで呼んだ順に setCookies に返り、読み直すと書いた値が見える', async () => {
    const { cookies } = await nextHeaders();
    const result = await runInNextRequestContext({ cookieHeader: 'old=1' }, async () => {
      const jar = await cookies();
      jar.set('s1', 'v1', { path: '/', httpOnly: true, maxAge: 60 });
      jar.set({ name: 's2', value: 'v2', secure: true });
      jar.delete('old');
      return (await cookies()).get('s1')?.value;
    });

    expect(result.value).toBe('v1');
    expect(result.setCookies).toEqual([
      { op: 'set', name: 's1', value: 'v1', options: { path: '/', httpOnly: true, maxAge: 60 } },
      { op: 'set', name: 's2', value: 'v2', options: { secure: true } },
      { op: 'delete', name: 'old', value: '', options: {} },
    ]);
    expect(result.redirect).toBeNull();
  });

  // @spec framework-guarantee-catalog @tc TC-FW-REQCTX-003
  it('redirect() は投げずに行き先の値として返り(それまでに書いた cookie も残る)、redirect でない例外はそのまま出る', async () => {
    const { cookies } = await nextHeaders();
    const redirect = await nextRedirect();
    const redirected = await runInNextRequestContext({ cookieHeader: '' }, async () => {
      (await cookies()).set('after', 'x');
      return redirect('/next-place');
    });
    const failure = await runInNextRequestContext({ cookieHeader: '' }, () => Promise.reject(new Error('boom'))).then(
      () => null,
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    );

    expect(redirected.redirect).toBe('/next-place');
    expect(redirected.value).toBeUndefined();
    expect(redirected.setCookies.map((cookie) => cookie.name)).toEqual(['after']);
    expect(failure).toBe('boom');

    // 型: 結果は `redirect` で分かれる和である。`redirect === null` の枝の `value` は `T`(型の断定なし)、redirect の枝は `value: undefined` と `redirect: string`。
    const plain = await runInNextRequestContext({ cookieHeader: '' }, async () => 42);
    if (plain.redirect === null) {
      expectTypeOf(plain.value).toEqualTypeOf<number>();
      const doubled: number = plain.value * 2;
      expect(doubled).toBe(84);
    } else {
      expectTypeOf(plain.value).toEqualTypeOf<undefined>();
      expectTypeOf(plain.redirect).toEqualTypeOf<string>();
    }
    expectTypeOf(redirected.setCookies).toEqualTypeOf<readonly CapturedCookie[]>();
    expectTypeOf(plain.setCookies).toEqualTypeOf<readonly CapturedCookie[]>();
  });

  // @spec framework-guarantee-catalog @tc TC-FW-REQCTX-004
  it('有料の口の関門の観測は同じ入口を通る(cookie が口に届く)。関門は文脈の部品を自前で持たない', async () => {
    const backend = installFakeBackend();
    try {
      const seen: (string | null)[] = [];
      const handler = async (): Promise<Response> => {
        const { cookies } = await nextHeaders();
        seen.push((await cookies()).get('probe')?.value ?? null);
        return Response.json({ error: 'unauthorized' }, { status: 401 });
      };
      const observation = await observeGate(handler, new Request('http://localhost/x', { method: 'POST' }), backend, 'probe=yes');
      const source = readFileSync(fileURLToPath(new URL('../../../testing/http/paid-gate.mts', import.meta.url)), 'utf-8');

      expect({ status: observation.status, seen }).toEqual({ status: 401, seen: ['yes'] });
      expect(source).toContain("from './next-request-context.mjs'");
      expect(source).not.toContain('workAsyncStorage');
    } finally {
      backend.dispose();
    }
  });

  // @spec framework-guarantee-catalog @tc TC-FW-REQCTX-006
  it('有料の口の関門の観測は、口が転送したとき行き先を thrown に名指す(転送を黙って捨てない)', async () => {
    const backend = installFakeBackend();
    try {
      const handler = async (): Promise<Response> => (await nextRedirect())('/login');
      const observation = await observeGate(handler, new Request('http://localhost/x', { method: 'POST' }), backend, '');

      expect({ status: observation.status, thrown: observation.thrown }).toEqual({ status: null, thrown: 'redirect:/login' });
    } finally {
      backend.dispose();
    }
  });
});
