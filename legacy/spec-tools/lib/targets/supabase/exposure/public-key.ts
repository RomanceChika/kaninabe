/**
 * 公開の鍵の確かめ(要求を 1 本も送る前に)。受けるのは、役が匿名の JWT(旧い形の公開の鍵)と `sb_publishable_` で始まる鍵だけ。
 *
 * 秘密の鍵(`sb_secret_`・役が匿名でない JWT)をこの問い合わせに渡すと、管理者の権限で尋ねることになり、「公開の鍵で見える範囲」を確かめたことにならない。
 * 理由の文面は固定で、鍵も JWT の中身(役の値を含む)も入れない。署名は確かめない(読めるのは形と役だけ)。
 */

import type { KeyCheck } from '../../../model/product/exposure-probe-adapter.js';

const PUBLISHABLE_PREFIX = 'sb_publishable_';
const SECRET_PREFIX = 'sb_secret_';
const BASE64URL = /^[A-Za-z0-9_-]+$/u;

const NOT_PUBLIC = 'the key is not the public key (role is not anonymous); the probe takes the public key only';
const UNREADABLE = "the key's kind cannot be read";

/** JWT の本体の役(読めなければ null)。 */
function roleOf(key: string): string | null {
  const parts = key.split('.');
  if (parts.length !== 3 || !parts.every((part) => BASE64URL.test(part))) return null;
  try {
    const payload: unknown = JSON.parse(Buffer.from(parts[1] ?? '', 'base64url').toString('utf8'));
    const role = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>)['role'] : undefined;
    return typeof role === 'string' ? role : null;
  } catch {
    return null;
  }
}

/**
 * 鍵が公開の鍵か確かめる。
 *
 * @param key 鍵(環境変数から読んだ値)
 */
export function checkPublicKey(key: string): KeyCheck {
  if (key.trim() === '') return { ok: false, reason: 'the key is empty' };
  if (key.startsWith(SECRET_PREFIX)) return { ok: false, reason: NOT_PUBLIC };
  if (key.startsWith(PUBLISHABLE_PREFIX)) return { ok: true };
  const role = roleOf(key);
  if (role === null) return { ok: false, reason: UNREADABLE };
  return role === 'anon' ? { ok: true } : { ok: false, reason: NOT_PUBLIC };
}
