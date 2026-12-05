import { describe, expect, it, vi } from 'vitest';
import { CLEAR_SITE_DATA, expireSession, failSignIn, signOut } from '../sign-out';
import type { SignOutConfig } from '../sign-out';
import { FAKE_AUTH_URL, createFakeAuthServer, sessionCookieValue } from './fakes/auth-server';

/** ログアウトの口(`sign-out.ts`)。 */

/** 同じオリジンのページからのフォーム送信(cookie つき)。 */
function post(cookie: string, headers: Record<string, string> = {}): Request {
  return new Request('https://app.example/api/auth/logout', {
    method: 'POST',
    headers: { 'sec-fetch-site': 'same-origin', origin: 'https://app.example', host: 'app.example', cookie, ...headers },
  });
}

/** Set-Cookie を名前ごとに引く。 */
function setCookies(response: Response): Map<string, string> {
  return new Map(response.headers.getSetCookie().map((value) => [value.split('=')[0] ?? '', value]));
}

describe('ログアウトの口', () => {
  // 点検 10 回目 B10-2 の探り: 着地を利用者の値(`?next=`)から作っても、外へは出ない(書いた人の誤りとして口が例外になる)。
  it.each([['https://evil.example/login'], ['//evil.example'], ['/\\evil.example'], ['/.//evil.example'], ['login'], ['']])('着地 %s が同じオリジンの相対パスでなければ、口は例外(cookie も消さず、外へ倒さない)', async (landingPath) => {
    const server = createFakeAuthServer();
    await expect(signOut(post(`__Host-auth=${sessionCookieValue(3000)}`), { endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch }, landingPath })).rejects.toThrow(/landingPath は同じオリジンの相対パス/u);
    expect(server.calls).toEqual([]);
  });

  it('この端末のセッションだけを閉じ(scope=local)、認証の cookie を全部消して、Clear-Site-Data つきで着地へ 303', async () => {
    const server = createFakeAuthServer();
    const config: SignOutConfig = { endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch }, landingPath: '/login', alsoExpire: ['__Host-carry'] };
    const cookie = [
      `__Host-auth=${sessionCookieValue(3000)}`,
      '__Host-auth-code-verifier=v',
      'sb-127-auth-token=legacy',
      'unrelated=x',
    ].join('; ');
    const response = await signOut(post(cookie), config);
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/login');
    expect(response.headers.get('clear-site-data')).toBe(CLEAR_SITE_DATA);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const logout = server.calls.find((call) => call.path === '/auth/v1/logout');
    expect(logout?.search).toBe('?scope=local');
    const cookies = setCookies(response);
    expect([...cookies.keys()].sort()).toEqual(['__Host-auth', '__Host-auth-code-verifier', '__Host-carry', 'sb-127-auth-token']);
    for (const value of cookies.values()) expect(value).toMatch(/=; Max-Age=0; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
  });

  it('認証基盤への問い合わせが失敗しても、この端末の cookie は必ず消す', async () => {
    const server = createFakeAuthServer({ logoutStatus: 500 });
    const response = await signOut(post(`__Host-auth=${sessionCookieValue(3000)}`), { endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch }, landingPath: '/login' });
    expect(response.status).toBe(303);
    expect(setCookies(response).get('__Host-auth')).toBe('__Host-auth=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax');
  });

  it('期限切れのセッションを更新してから閉じても、更新したトークンを書き戻さず、認証の cookie を全部消す', async () => {
    const server = createFakeAuthServer();
    const response = await signOut(post(`__Host-auth=${sessionCookieValue(-60)}`), { endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch }, landingPath: '/login' });
    expect(response.status).toBe(303);
    const written = response.headers.getSetCookie();
    expect(written.length).toBeGreaterThan(0);
    for (const value of written) expect(value).toMatch(/^[^=]+=; Max-Age=0; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
  });

  it('http のページから https の口へ送らせたログアウトは 403(スキームも比べる)', async () => {
    const server = createFakeAuthServer();
    const config: SignOutConfig = { endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch }, landingPath: '/login' };
    const response = await signOut(post(`__Host-auth=${sessionCookieValue(3000)}`, { origin: 'http://app.example' }), config);
    expect(response.status).toBe(403);
    expect(server.calls).toEqual([]);
  });

  it('同じオリジンのページから出たと確かめられない要求は 403(セッションを閉じない)、状態を変えないメソッドは 405', async () => {
    const server = createFakeAuthServer();
    const config: SignOutConfig = { endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch }, landingPath: '/login' };
    const crossSite = await signOut(post(`__Host-auth=${sessionCookieValue(3000)}`, { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' }), config);
    expect(crossSite.status).toBe(403);
    expect(crossSite.headers.getSetCookie()).toEqual([]);
    expect(server.calls).toEqual([]);
    const get = await signOut(new Request('https://app.example/api/auth/logout'), config);
    expect(get.status).toBe(405);
  });
});

/** サインインの帰り道(GET。出どころの確認も POST も要らない)から呼ぶ部品。 */
function get(cookie: string): Request {
  return new Request('https://app.example/api/auth/callback?code=x', { method: 'GET', headers: { host: 'app.example', cookie } });
}

describe('サインインの帰り道から使う部品(expireSession / failSignIn)', () => {
  it('expireSession は GET の要求でも、セッションを閉じて認証の cookie を全部消す掃除を返す', async () => {
    const server = createFakeAuthServer();
    const expiry = await expireSession(get(`__Host-auth=${sessionCookieValue(3000)}; __Host-auth-code-verifier=v; unrelated=x`), {
      endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch },
      alsoExpire: ['__Host-carry'],
    });
    expect(expiry.closed).toBe(true);
    expect(server.calls.find((call) => call.path === '/auth/v1/logout')?.search).toBe('?scope=local');
    expect([...new Set(expiry.sweep.map((write) => write.name))].sort()).toEqual(['__Host-auth', '__Host-auth-code-verifier', '__Host-carry']);
  });

  it('expireSession は認証基盤が失敗しても例外を投げず、cookie の掃除を返す(closed は false)', async () => {
    const server = createFakeAuthServer({ logoutStatus: 500 });
    const expiry = await expireSession(get(`__Host-auth=${sessionCookieValue(3000)}`), { endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch } });
    expect(expiry.closed).toBe(false);
    expect(expiry.sweep.map((write) => write.name)).toContain('__Host-auth');
  });

  it('failSignIn は失敗の着地へ 303・cookie を全部消し・Clear-Site-Data つき、sign_in_callback_failed に不変条件の ID を載せる', async () => {
    const server = createFakeAuthServer();
    const records: unknown[] = [];
    const response = await failSignIn(get(`__Host-auth=${sessionCookieValue(3000)}`), {
      endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch },
      failurePath: '/login?error=refused',
      decision: 'registration_refused',
      invariant: 'INV-MEMBER-001',
      logger: { write: (record) => records.push(record) },
    });
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/login?error=refused');
    expect(response.headers.get('clear-site-data')).toBe(CLEAR_SITE_DATA);
    expect(setCookies(response).get('__Host-auth')).toBe('__Host-auth=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax');
    expect(records).toHaveLength(1);
    expect(records[0]).toEqual({ level: 'warn', security_event: 'sign_in_callback_failed', actor_id: null, decision: 'registration_refused', request_id: null, invariant: 'INV-MEMBER-001' });
  });

  it('failSignIn は失敗の着地が同じオリジンの相対パスでなければ例外(cookie も消さず、外へ倒さない)', async () => {
    const server = createFakeAuthServer();
    await expect(
      failSignIn(get(`__Host-auth=${sessionCookieValue(3000)}`), { endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch }, failurePath: 'https://evil.example/', decision: 'x' }),
    ).rejects.toThrow(/failurePath は同じオリジンの相対パス/u);
    expect(server.calls).toEqual([]);
  });

  it('帰り道の要求に検証子しか無くても、pending で渡した交換直後のセッションを閉じ、その cookie も消す', async () => {
    const server = createFakeAuthServer();
    const pending = [{ name: '__Host-auth', value: sessionCookieValue(3000), options: { maxAge: 3600, path: '/' as const, httpOnly: true as const, secure: true as const, sameSite: 'lax' as const } }];
    const expiry = await expireSession(get('__Host-auth-code-verifier=v'), { endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch }, pending });
    expect(expiry.closed).toBe(true);
    expect(server.calls.find((call) => call.path === '/auth/v1/logout')?.authorization).toBe('Bearer old-access-token');
    expect([...new Set(expiry.sweep.map((write) => write.name))].sort()).toEqual(['__Host-auth', '__Host-auth-code-verifier']);
    for (const write of expiry.sweep) expect(write.value).toBe('');
  });

  it('pending が無ければ、検証子しか無い要求では閉じる相手が無い(認証基盤のセッションは閉じない)', async () => {
    const server = createFakeAuthServer();
    const expiry = await expireSession(get('__Host-auth-code-verifier=v'), { endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch } });
    expect(server.calls.find((call) => call.path === '/auth/v1/logout')?.authorization ?? null).toBeNull();
    expect([...new Set(expiry.sweep.map((write) => write.name))]).toEqual(['__Host-auth-code-verifier']);
  });

  it('cookie の無い GET: 掃除は alsoExpire だけで、例外は出ない', async () => {
    const server = createFakeAuthServer();
    const expiry = await expireSession(new Request('https://app.example/api/auth/callback'), { endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch }, alsoExpire: ['__Host-carry'] });
    expect(expiry.sweep.map((write) => write.name)).toEqual(['__Host-carry']);
  });

  it.each([
    ['fetch が拒否される', () => ({ url: FAKE_AUTH_URL, anonKey: 'anon', fetch: (() => Promise.reject(new Error('down'))) as typeof fetch })],
    ['接続先の URL が解釈できない', () => ({ url: 'not a url', anonKey: 'anon' })],
  ])('認証基盤が例外でも(%s)、expireSession は掃除を返し、failSignIn は 303 と 1 行の記録を返す', async (_name, makeEndpoint) => {
    const cookie = `__Host-auth=${sessionCookieValue(3000)}; __Host-auth-code-verifier=v`;
    const expiry = await expireSession(get(cookie), { endpoint: makeEndpoint() });
    expect(expiry.closed).toBe(false);
    expect([...new Set(expiry.sweep.map((write) => write.name))].sort()).toEqual(['__Host-auth', '__Host-auth-code-verifier']);
    const records: unknown[] = [];
    const response = await failSignIn(get(cookie), { endpoint: makeEndpoint(), failurePath: '/login', decision: 'registration_refused', logger: { write: (record) => records.push(record) } });
    expect(response.status).toBe(303);
    expect(setCookies(response).get('__Host-auth')).toBe('__Host-auth=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax');
    expect(records).toHaveLength(1);
  });

  it.each([[''], ['Registration Refused'], ['x\ny'], ['a'.repeat(65)], ['member@example.com']])('failSignIn は decision が固定のコードの形でなければ例外(%j。記録も cookie の掃除もしない)', async (decision) => {
    const server = createFakeAuthServer();
    await expect(failSignIn(get('__Host-auth-code-verifier=v'), { endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch }, failurePath: '/login', decision })).rejects.toThrow(/decision は/u);
    expect(server.calls).toEqual([]);
  });

  it('pending の名前は、セッションの cookie の名前でなくても掃除に入る(pending が自分の名前を持ち込む)', async () => {
    const server = createFakeAuthServer();
    const pending = [{ name: '__Host-other', value: 'x', options: { maxAge: 3600, path: '/' as const, httpOnly: true as const, secure: true as const, sameSite: 'lax' as const } }];
    const expiry = await expireSession(get('unrelated=y'), { endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch }, pending });
    expect(expiry.sweep.map((write) => write.name)).toContain('__Host-other');
  });

  it('要求にすでに別のセッションがあっても、閉じるのは pending の(交換直後の)セッションで、古い方ではない', async () => {
    const server = createFakeAuthServer();
    const options = { maxAge: 3600, path: '/' as const, httpOnly: true as const, secure: true as const, sameSite: 'lax' as const };
    const pending = [{ name: '__Host-auth', value: sessionCookieValue(3000, 'new-refresh-token', 'new-access-token'), options }];
    await expireSession(get(`__Host-auth=${sessionCookieValue(3000, 'old-refresh-token', 'old-access-token')}`), { endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch }, pending });
    expect(server.calls.find((call) => call.path === '/auth/v1/logout')?.authorization).toBe('Bearer new-access-token');
  });

  it('pending に同じ名前が複数あれば、あとのものが勝つ(ブラウザが最後の Set-Cookie を採るのと同じ)', async () => {
    const server = createFakeAuthServer();
    const options = { maxAge: 3600, path: '/' as const, httpOnly: true as const, secure: true as const, sameSite: 'lax' as const };
    const pending = [
      { name: '__Host-auth', value: sessionCookieValue(3000, 'first', 'first-access-token'), options },
      { name: '__Host-auth', value: sessionCookieValue(3000, 'last', 'last-access-token'), options },
    ];
    await expireSession(get('unrelated=y'), { endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch }, pending });
    expect(server.calls.find((call) => call.path === '/auth/v1/logout')?.authorization).toBe('Bearer last-access-token');
  });

  it('logger を渡さなければ、failSignIn は標準出力に 1 行 1 JSON で記録する', async () => {
    const server = createFakeAuthServer();
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    try {
      await failSignIn(get('__Host-auth-code-verifier=v'), { endpoint: { url: FAKE_AUTH_URL, anonKey: 'anon', fetch: server.fetch }, failurePath: '/login', decision: 'guild_check_failed' });
      expect(info).toHaveBeenCalledTimes(1);
      expect(JSON.parse(String(info.mock.calls[0]?.[0]))).toMatchObject({ level: 'warn', security_event: 'sign_in_callback_failed', decision: 'guild_check_failed' });
    } finally {
      info.mockRestore();
    }
  });
});
