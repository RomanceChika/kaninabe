/**
 * **Server Action を実物のまま呼ぶテストのための、Next.js の要求の文脈**(テストの道具。製品の実行時には読まない)。
 *
 * Server Action は `next/headers` の `cookies()` / `headers()` を読み、`cookies().set(…)` で cookie を書き、`redirect(…)` で終わる。
 * これらは Next.js が要求ごとに作る文脈の中でしか動かない。この道具は、その文脈を最小の形で作って関数を 1 つ実行する。
 * 実行時パッケージは `next` を必須の peer にしており(`^16`)、Next の非公開の内部モジュールに依る部分をこのファイル 1 つに閉じる
 * 仕組みが固定した Next の版で `TC-FW-REQCTX` が見る。製品が別の版を使い内部が無いときは、名指しで投げる(`Next の内部 … が見つからない`)。
 *
 * ## 契約
 *
 *   - `fn` の中で、`cookies()` と `headers()` は Server Action の要求と同じように動く(cookie は読める。外では読めない)
 *   - `cookies().set(…)` と `cookies().delete(…)` は、呼んだ順に `setCookies` に記録される(名前・値・属性)
 *   - `redirect(…)` は**投げずに**、結果の `redirect`(行き先の文字列)として返り、そのとき `value` は `undefined` になる。`redirect` が無ければ `null`(`value` は `fn` の戻り値)。結果の型は `redirect` で分かれる和で、`redirect === null` を確かめると `value` は `T` になる
 *   - 入口 `@kaninabe/runtime/testing/http/next-request-context` が指すのはこの `.mts`(パッケージの `testing/` の下)で、`dist/` の下には無い
 *   - ほかの Next の仕組み(`revalidatePath` / `after()` など)は契約の外で、Next 自身のエラーがそのまま出る
 *
 * 前提: `globalThis.AsyncLocalStorage` を、Next の内部モジュールが読み込まれる前に注入しておく
 * (`./next-async-context.mts` かローカルの `setup-env.mts` を setupFiles に置く)。
 *
 * ## 使う Next の内部モジュール(読み込みと在ることの確認は `./next-request-internals.mts` に閉じる。公開の入口ではない)
 *
 * | 指定子 | 使うもの |
 * |---|---|
 * | `work-async-storage.external` | `workAsyncStorage`(作業の文脈) |
 * | `work-unit-async-storage.external` | `workUnitAsyncStorage`(要求の文脈) |
 * | `web/spec-extension/cookies` | `RequestCookies` |
 * | `web/spec-extension/adapters/request-cookies` | `MutableRequestCookiesAdapter`(書ける cookie) |
 * | `web/spec-extension/adapters/headers` | `HeadersAdapter` |
 * | `client/components/redirect` | `getURLFromRedirectError`(`redirect` の行き先を読む) |
 */

import { loadRequestStores } from './next-request-internals.mjs';

/** 要求の文脈に渡す入力。 */
export interface RequestContextInput {
  /** `name=value; …` の Cookie ヘッダ(空文字 = cookie なし)。 */
  readonly cookieHeader: string;
  /** 足す要求ヘッダ(任意。名前は小文字で渡す)。 */
  readonly headers?: Readonly<Record<string, string>>;
}

/** 記録した cookie の書き込み 1 件(`cookies().set` / `cookies().delete`)。 */
export interface CapturedCookie {
  readonly op: 'set' | 'delete';
  readonly name: string;
  /** `set` の値(`delete` では空文字)。 */
  readonly value: string;
  /** 属性(`path` / `httpOnly` / `maxAge` …。渡した分だけ)。 */
  readonly options: Readonly<Record<string, unknown>>;
}

/** 要求の文脈の中で実行した結果のうち、どちらの枝にもある欄。 */
interface RequestContextRecord {
  /** 書いた cookie(呼んだ順)。 */
  readonly setCookies: readonly CapturedCookie[];
}

/**
 * 要求の文脈の中で実行した結果。`redirect` で分かれる和である(設計: `fn` は redirect で終わる Server Action でもよい)。
 * `redirect === null` を確かめると `value` は `T` になる(型の断定は要らない)。
 */
export type RequestContextResult<T> =
  | (RequestContextRecord & {
      /** `fn` の戻り値。 */
      readonly value: T;
      /** `redirect(…)` で終わらなかった。 */
      readonly redirect: null;
    })
  | (RequestContextRecord & {
      /** `redirect(…)` で終わったので、戻り値は無い。 */
      readonly value: undefined;
      /** `redirect(…)` の行き先。 */
      readonly redirect: string;
    });

/** `cookies().set` / `delete` の引数(`(name, value, options)` か `({ name, value, …options })`)を記録の 1 件にする。 */
function capturedOf(op: 'set' | 'delete', args: readonly unknown[]): CapturedCookie {
  const [first, second, third] = args;
  if (typeof first === 'object' && first !== null) {
    const { name, value, ...options } = first as { name: string; value?: string } & Record<string, unknown>;
    return { op, name, value: op === 'set' ? (value ?? '') : '', options };
  }
  const options = op === 'set' ? third : second;
  return { op, name: String(first), value: op === 'set' ? String(second ?? '') : '', options: typeof options === 'object' && options !== null ? (options as Record<string, unknown>) : {} };
}

/**
 * 書ける cookie の入れ物を、`set` と `delete` の呼び出しを記録する覆いで包む(中身は Next の本物。読み出しはそのまま通す)。
 *
 * @param inner - Next の書ける cookie
 * @param record - 記録の口
 * @returns 覆った入れ物
 */
function recording(inner: object, record: (captured: CapturedCookie) => void): unknown {
  const proxy: object = new Proxy(inner, {
    get(target, property, receiver): unknown {
      if (property === 'set' || property === 'delete') {
        return (...args: unknown[]): unknown => {
          record(capturedOf(property, args));
          (Reflect.get(target, property, receiver) as (...a: unknown[]) => unknown).apply(target, args);
          return proxy;
        };
      }
      const value: unknown = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value;
    },
  });
  return proxy;
}

/**
 * Server Action の要求の文脈の中で、非同期関数を 1 つ実行する(契約はファイルの先頭)。
 *
 * @param input - cookie ヘッダと足すヘッダ
 * @param fn - 文脈の中で実行する処理
 * @returns 戻り値・書いた cookie・`redirect` の行き先
 */
export async function runInNextRequestContext<T>(input: RequestContextInput, fn: () => Promise<T>): Promise<RequestContextResult<T>> {
  const stores = await loadRequestStores();
  const headers = new Headers();
  if (input.cookieHeader !== '') headers.set('cookie', input.cookieHeader);
  headers.set('x-request-id', 'request-context');
  for (const [name, value] of Object.entries(input.headers ?? {})) headers.set(name, value);
  const requestCookies = new stores.RequestCookies(headers);
  const setCookies: CapturedCookie[] = [];
  const workStore = { route: '/__request-context__', page: '/__request-context__', isStaticGeneration: false, forceStatic: false, dynamicShouldError: false };
  const workUnitStore = {
    type: 'request' as const,
    phase: 'action' as const,
    headers: stores.HeadersAdapter.seal(headers),
    cookies: requestCookies,
    userspaceMutableCookies: recording(stores.MutableRequestCookiesAdapter.wrap(requestCookies) as object, (captured) => setCookies.push(captured)),
    url: { pathname: workStore.route, search: '' },
  };
  try {
    const value = await stores.workAsyncStorage.run(workStore, () => stores.workUnitAsyncStorage.run(workUnitStore, fn));
    return { value, setCookies, redirect: null };
  } catch (error) {
    const to = stores.getURLFromRedirectError(error);
    if (to === null) throw error;
    return { value: undefined, setCookies, redirect: to };
  }
}
