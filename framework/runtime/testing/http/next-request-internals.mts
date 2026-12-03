/**
 * **Next.js の非公開の内部モジュールを読む口**(`./next-request-context.mts` だけが使う。`package.json` の `exports` には載せない)。
 *
 * 読み込みと、使う部品(関数・メソッド)が在ることの確認をここに閉じる。内部が無い版では、内部の名前と動作を確かめた版を挙げて投げる
 * (`TC-FW-REQCTX-005`。内部を読む口を差し替えて試す)。使う内部の一覧は `./next-request-context.mts` の先頭の表が正。
 */

/** Next.js の要求単位の文脈を作る部品(非公開の内部モジュール。型を持たないので、使う形だけを書く)。 */
export interface RequestStores {
  readonly workAsyncStorage: { run<T>(store: unknown, callback: () => T): T };
  readonly workUnitAsyncStorage: { run<T>(store: unknown, callback: () => T): T };
  readonly RequestCookies: new (headers: Headers) => unknown;
  readonly MutableRequestCookiesAdapter: { wrap(cookies: unknown, onUpdate?: (serialized: string[]) => void): unknown };
  readonly HeadersAdapter: { seal(headers: Headers): unknown };
  readonly getURLFromRedirectError: (error: unknown) => string | null;
}

/** 内部モジュールの指定子(変数に置くのは、型検査が内部の型に依らないため)。 */
const NEXT_INTERNALS = {
  work: 'next/dist/server/app-render/work-async-storage.external.js',
  workUnit: 'next/dist/server/app-render/work-unit-async-storage.external.js',
  cookies: 'next/dist/server/web/spec-extension/cookies.js',
  requestCookies: 'next/dist/server/web/spec-extension/adapters/request-cookies.js',
  headers: 'next/dist/server/web/spec-extension/adapters/headers.js',
  redirect: 'next/dist/client/components/redirect.js',
} as const;

/** 内部が見つからないときの、名指しの失敗(動作を確かめた版を添える)。 */
function missingInternal(name: string): Error {
  return new Error(`runInNextRequestContext: Next の内部 ${name} が見つからない(動作を確かめた版は 16.4.2)`);
}

/** 内部モジュールを読む口(動的 import。`globalThis.AsyncLocalStorage` の注入より前に評価させない)。 */
async function importInternal(specifier: string): Promise<Record<string, unknown>> {
  return (await import(/* @vite-ignore */ specifier)) as Record<string, unknown>;
}

/**
 * 内部モジュールを読み、使う部品が在ることを確かめる。読めない・使う部品が無い・形が違うときは、内部の名前を挙げて投げる。
 *
 * @param importer - 内部モジュールを読む口(既定は動的 import。内部が無い版の失敗を試すテスト `TC-FW-REQCTX-005` が差し替える注入点)
 * @returns 要求の文脈を作る部品
 */
export async function loadRequestStores(importer: (specifier: string) => Promise<Record<string, unknown>> = importInternal): Promise<RequestStores> {
  const load = async (specifier: string): Promise<Record<string, unknown>> => {
    try {
      return await importer(specifier);
    } catch (cause) {
      throw Object.assign(missingInternal(specifier), { cause });
    }
  };
  const [work, workUnit, cookies, requestCookies, headers, redirect] = await Promise.all(
    [NEXT_INTERNALS.work, NEXT_INTERNALS.workUnit, NEXT_INTERNALS.cookies, NEXT_INTERNALS.requestCookies, NEXT_INTERNALS.headers, NEXT_INTERNALS.redirect].map(load),
  );
  /** 部品(`member` があればその関数まで)が在ることを確かめて取り出す。 */
  const pick = <T,>(module: Record<string, unknown> | undefined, name: string, member?: string): T => {
    const value = module?.[name];
    const inner = member === undefined ? value : (value as Record<string, unknown> | undefined)?.[member];
    if (typeof inner !== 'function') throw missingInternal(member === undefined ? name : `${name}.${member}`);
    return value as T;
  };
  return {
    workAsyncStorage: pick(work, 'workAsyncStorage', 'run'),
    workUnitAsyncStorage: pick(workUnit, 'workUnitAsyncStorage', 'run'),
    RequestCookies: pick(cookies, 'RequestCookies'),
    MutableRequestCookiesAdapter: pick(requestCookies, 'MutableRequestCookiesAdapter', 'wrap'),
    HeadersAdapter: pick(headers, 'HeadersAdapter', 'seal'),
    getURLFromRedirectError: pick(redirect, 'getURLFromRedirectError'),
  };
}
