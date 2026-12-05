/**
 * **ログアウトの口**(POST)の中身。ヘッダのログアウトのボタンは、スクリプトを要らないフォームの送信でここを叩く。
 *
 * 設計: 設計メモ「サーバーだけがセッションを持つ形」 §6-2
 *
 *   1. 要求の出どころを確かめる(同じオリジンのページから出たと確かめられなければ 403。`SameSite=Lax` は別のサイトからの
 *      POST に cookie を付けないので、二重の守りになる)
 *   2. サーバーのクライアントでセッションを閉じる。**範囲は「この端末だけ」**(`local`)。
 *      ほかの端末からのログアウトは、自分のセッションの一覧の束で別の操作にする
 *   3. 要求に載っていた認証の cookie を全部消す(ライブラリが消す分に加えて、検証子・運ぶ値・移行前の名前の残りも)。
 *      認証基盤への問い合わせが失敗しても —— ライブラリが error を返しても、**例外を投げても**(クライアントの組み立てを含む)——
 *      この端末の cookie は必ず消す(ログアウトを押した人を、ログインのまま残さない)。ライブラリがこの応答で書こうとした
 *      cookie も、値を載せずに全部消す側へ倒す(途中で更新したトークンを書き戻して、ログアウトの応答がセッションを配らない)
 *   4. 着地へ 303。`Clear-Site-Data` で、ブラウザに残ったこのサイトのキャッシュ・cookie・保存領域も消させる(V14.3.1)
 */

import { expiredCookie, isSessionCookieName } from './cookie-policy';
import type { CookieWrite } from './cookie-policy';
import { redirectResponse, refusalResponse, requestCookies, sameOriginPath } from './http-response';
import { isSameOriginRequest, isStateChangingMethod, recordOriginRefusal } from '@kaninabe/runtime/http/request-origin';
import type { Logger } from '@kaninabe/runtime/ports';
import { recordAuthEvent, requestIdOf, stdoutLogger } from '@kaninabe/runtime/security-log';
import { createSessionClient, legacyCookieRemovals } from './session-client';
import type { AuthEndpoint, AuthOnlyDatabase } from './session-client';

/** ブラウザに残ったこのサイトのデータを消させるヘッダの値(キャッシュ・cookie・保存領域)。 */
export const CLEAR_SITE_DATA = '"cache", "cookies", "storage"';

/** ログアウトの口の設定(製品が渡す)。 */
export interface SignOutConfig {
  /** 認証基盤の接続先。 */
  readonly endpoint: AuthEndpoint;
  /** ログアウトのあとの着地(同じオリジンの相対パス。通らなければ口は例外 — 外の URL にも `'/'` にも置き換えない)。 */
  readonly landingPath: string;
  /** ほかに消す cookie の名前(サインインの往復で運ぶ値など。`__Host-` で始まるもの)。 */
  readonly alsoExpire?: readonly string[];
  /**
   * 認証の事象(ログアウト・認証基盤のセッションを閉じられなかったこと・出どころの拒否)を記録する出力口(省略は標準出力。V16.3.1)。
   * 載せるのは事象・結末・実行者のメンバー ID・要求の識別子だけで、トークン・cookie・メールアドレスは載せない。
   */
  readonly logger?: Logger;
}

/** 署名を確かめたクレームのうち、実行者の ID(`sub`)を読む口(Supabase のクライアントの `auth.getClaims` の形)。 */
export interface SubjectReader {
  readonly auth: { getClaims?: () => Promise<{ readonly data: { readonly claims: { readonly sub?: unknown } } | null; readonly error: unknown }> };
}

/**
 * ログアウトする人のメンバー ID を、署名を確かめたクレームから読む(記録のため。読めなければ `null` で、ログアウトは止めない)。
 *
 * @param client - リクエストのセッションを載せたクライアント
 * @returns メンバー ID。未ログイン・期限切れ・読めない場合は `null`
 */
export async function subjectOf(client: SubjectReader): Promise<string | null> {
  try {
    const claims = await client.auth.getClaims?.();
    const subject = claims?.data?.claims.sub;
    return claims?.error === null && typeof subject === 'string' && subject !== '' ? subject : null;
  } catch {
    return null;
  }
}

/**
 * ログアウトの口を処理する。
 *
 * @param request - ブラウザからの要求(POST のフォーム送信)
 * @param config - 製品の設定
 * @returns 着地への 303(相対パス。認証の cookie を全部消し、`Clear-Site-Data` つき)、または 403 / 405
 * @throws {Error} `landingPath` が同じオリジンの相対パスでないとき(書いた人の誤り)
 */
export async function signOut(request: Request, config: SignOutConfig): Promise<Response> {
  const landing = sameOriginPath(config.landingPath, 'landingPath');
  const logger = config.logger ?? stdoutLogger;
  const requestId = requestIdOf(request.headers);
  if (!isStateChangingMethod(request.method)) return refusalResponse(405);
  if (!isSameOriginRequest(request)) {
    recordOriginRefusal(request.headers, logger);
    return refusalResponse(403);
  }

  const expiry = await expireSession(request, config);
  recordAuthEvent(logger, {
    event: expiry.closed ? 'signed_out' : 'sign_out_degraded',
    actorId: expiry.actorId,
    decision: expiry.closed ? 'session_ended' : 'backend_failed',
    requestId,
  });
  return redirectResponse(landing, expiry.sweep, { ...expiry.headers, 'Clear-Site-Data': CLEAR_SITE_DATA });
}

/** `expireSession` の設定。 */
export interface ExpireSessionConfig extends Pick<SignOutConfig, 'endpoint' | 'alsoExpire'> {
  /**
   * 帰り道が**このあと応答に書こうとしていた** cookie(コードの交換で作ったセッションなど。要求にはまだ無い)。
   * このセッションも閉じ、その cookie も消す側に倒す(失敗の応答が、新しいセッションを配らない)。省略は無し。
   * **交換が出した書き込みを、消すものも含めて全部そのまま渡す**(新しい値だけだと、要求に残った古い同名の cookie が先に読まれ、古い方を閉じる)。
   */
  readonly pending?: readonly CookieWrite[];
}

/** `expireSession` の結果(この端末のセッションを閉じた結末と、応答に載せる cookie の掃除)。 */
export interface SessionExpiry {
  /** 認証基盤のセッションを閉じられたか(失敗しても cookie は消す。記録にだけ使う)。 */
  readonly closed: boolean;
  /** 閉じる前に読めた実行者のメンバー ID(読めなければ `null`)。 */
  readonly actorId: string | null;
  /** 応答に載せる cookie の書き込み(認証の cookie を全部消す)。 */
  readonly sweep: readonly CookieWrite[];
  /** 応答に足すキャッシュ抑止のヘッダ。 */
  readonly headers: Readonly<Record<string, string>>;
}

/**
 * **この端末のセッションを閉じて、認証の cookie を全部消す**(POST でも同じオリジンの確認でもない部品)。
 *
 * ログアウトの口(`signOut`)の中身であり、OAuth のサインインの**帰り道(GET)**が、途中で断ると決めたとき(例: ギルドの所属を確かめられない)に
 * 使う。認証基盤への問い合わせが失敗しても、例外を投げても、cookie は必ず消す(`sweep`)。**これ自体は口ではない**: 製品の帰り道の
 * 処理の中で、**コードの交換が成功したあと**に呼ぶ(交換が作ったセッションは `pending` で渡す)。コードや state の検査が通る前の失敗(コードが無い・検証子が合わない)で呼ぶと、
 * 他のサイトからの GET(`/callback?code=偽`)で、いまのセッションをログアウトさせられる —— その失敗は、cookie に触れない固定の着地への転送で返す。GET の口として直接公開しない。
 *
 * @param request - ブラウザからの要求(cookie を読むだけ。メソッドと出どころは見ない)
 * @param config - 製品の設定(`endpoint` と `alsoExpire`)
 * @returns 結末と、応答に載せる cookie の掃除・ヘッダ
 */
export async function expireSession(request: Request, config: ExpireSessionConfig): Promise<SessionExpiry> {
  // 帰り道がコードの交換で作ったばかりのセッションは、要求の cookie にはまだ無い(応答に書く cookie の側にだけある)。
  // 渡された `pending` を要求の cookie に重ねて読み、そのセッションも閉じ、掃除の名前にも入れる。
  // 同じ名前が複数あれば、あとのものが勝つ(ブラウザは最後の Set-Cookie を採る)。
  const pending = [...new Map((config.pending ?? []).map((write) => [write.name, write] as const)).values()];
  const pendingNames = new Set(pending.map((write) => write.name));
  const cookies = [...requestCookies(request).filter((cookie) => !pendingNames.has(cookie.name)), ...pending.map(({ name, value }) => ({ name, value }))];
  const written: string[] = pending.map((write) => write.name);
  const headers: Record<string, string> = {};
  let actorId: string | null = null;
  let closed = false;
  try {
    const client = createSessionClient<AuthOnlyDatabase, 'public'>(config.endpoint, {
      getAll: () => cookies,
      setAll: (writes, cacheHeaders) => {
        written.push(...writes.map((write) => write.name));
        Object.assign(headers, cacheHeaders);
      },
    });
    actorId = await subjectOf(client);
    // 失敗(期限切れ・認証基盤に届かない)でも、下でこの端末の cookie を必ず消す。結果は記録にだけ使う(利用者の操作は変えない)。
    const closing = await client.auth.signOut({ scope: 'local' });
    closed = closing.error === null || closing.error === undefined;
  } catch {
    // 例外(認証基盤の応答の形の崩れ・ライブラリの不具合・設定の誤り)でも同じ: この端末の cookie を消す応答を必ず返す。
    // 理由は応答に書かない(ログアウトの成否は利用者の操作を変えない)。
  }

  const sweep: CookieWrite[] = [
    ...[...cookies.map((cookie) => cookie.name).filter(isSessionCookieName), ...written, ...(config.alsoExpire ?? [])].map(expiredCookie),
    ...legacyCookieRemovals(cookies),
  ];
  return { closed, actorId, sweep, headers };
}

/** 結末の固定のコードとして受け付ける形。 */
const DECISION_CODE_SHAPE = /^[a-z0-9_]{1,64}$/u;

/** `failSignIn` の設定。 */
export interface FailSignInConfig extends ExpireSessionConfig, Pick<SignOutConfig, 'logger'> {
  /** 失敗の着地(同じオリジンの相対パス。通らなければ例外)。 */
  readonly failurePath: string;
  /** 結末の固定のコード(`decision` に載る。小文字・数字・`_` の 1〜64 字。通らなければ例外 — 利用者の値や理由文を載せない)。 */
  readonly decision: string;
  /** 製品が自前の保証で止めたときの不変条件の ID(`INV-*`。形が合わなければ載らない)。 */
  readonly invariant?: string;
}

/**
 * **サインインの帰り道(GET)を失敗として閉じる**: セッションを閉じ、認証の cookie を全部消し、`sign_in_callback_failed` を記録して、
 * 失敗の着地へ 303 を返す。`expireSession` と同じく、製品の帰り道の中から呼ぶ部品であり、口ではない。
 *
 * @param request - 帰り道の要求
 * @param config - 製品の設定
 * @returns 失敗の着地への 303(認証の cookie を全部消し、`Clear-Site-Data` つき)
 * @throws {Error} `failurePath` が同じオリジンの相対パスでないとき、`decision` が固定のコードの形でないとき(書いた人の誤り)
 */
export async function failSignIn(request: Request, config: FailSignInConfig): Promise<Response> {
  const landing = sameOriginPath(config.failurePath, 'failurePath');
  if (!DECISION_CODE_SHAPE.test(config.decision)) throw new Error('decision は小文字・数字・_ の 1〜64 字の固定のコードです(利用者の値や理由文は載せない)');
  const expiry = await expireSession(request, config);
  recordAuthEvent(config.logger ?? stdoutLogger, {
    event: 'sign_in_callback_failed',
    actorId: expiry.actorId,
    decision: config.decision,
    requestId: requestIdOf(request.headers),
    ...(config.invariant === undefined ? {} : { invariant: config.invariant }),
  });
  return redirectResponse(landing, expiry.sweep, { ...expiry.headers, 'Clear-Site-Data': CLEAR_SITE_DATA });
}
