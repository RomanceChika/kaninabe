/**
 * Next.js の内部が無いときの、要求の文脈の道具の失敗(保証 `fw_next_request_context`。TC-FW-REQCTX-005)。
 *
 * 製品が仕組みの固定した版と別の Next を使い、道具が読む内部の部品が無いとき、黙って壊れず、内部の名前と動作を確かめた版を挙げて投げる。
 * 内部を読む口は注入点(`next-request-internals.mts` の `loadRequestStores` の引数。公開の入口ではないので相対 import で引く)で、本物の内部から部品を 1 つ欠いたものを返す(モジュールの差し替えはしない)。
 */

import { readFileSync } from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadRequestStores } from '../../../testing/http/next-request-internals.mjs';

beforeAll(() => {
  (globalThis as { AsyncLocalStorage?: typeof AsyncLocalStorage }).AsyncLocalStorage ??= AsyncLocalStorage;
});

/** 本物の内部を読む(1 つの内部だけ差し替えられる)。 */
function importerWith(specifier: string, replacement: Record<string, unknown>): (name: string) => Promise<Record<string, unknown>> {
  return async (name) => (name === specifier ? replacement : ((await import(/* @vite-ignore */ name)) as Record<string, unknown>));
}

/** 読み込みで投げたメッセージ(投げなければ印)。 */
async function failureOf(importer: (name: string) => Promise<Record<string, unknown>>): Promise<string> {
  return loadRequestStores(importer).then(
    () => '(投げない)',
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );
}

describe('Next の内部が無い', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-REQCTX-005
  it('使う部品(関数・メソッド)が無いと、内部の名前と動作を確かめた版を挙げて投げる', async () => {
    const noRedirect = await failureOf(importerWith('next/dist/client/components/redirect.js', {}));
    const noSeal = await failureOf(importerWith('next/dist/server/web/spec-extension/adapters/headers.js', { HeadersAdapter: {} }));
    const noModule = await failureOf(async () => Promise.reject(new Error('no such module')));
    const intact = await failureOf(importerWith('unused', {}));

    const manifest = readFileSync(fileURLToPath(new URL('../../../package.json', import.meta.url)), 'utf-8');

    expect(manifest).not.toContain('next-request-internals');
    expect(noRedirect).toBe('runInNextRequestContext: Next の内部 getURLFromRedirectError が見つからない(動作を確かめた版は 16.4.2)');
    expect(noSeal).toBe('runInNextRequestContext: Next の内部 HeadersAdapter.seal が見つからない(動作を確かめた版は 16.4.2)');
    expect(noModule).toContain('runInNextRequestContext: Next の内部 next/dist/');
    expect(intact).toBe('(投げない)');
  });
});
