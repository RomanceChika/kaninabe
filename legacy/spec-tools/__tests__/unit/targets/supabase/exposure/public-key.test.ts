/**
 * 公開の鍵の確かめ(`lib/targets/supabase/exposure/public-key.ts`)のユニットテスト。
 *
 * 規約網羅(surface-spec-writing.md §本番は deploy のたびに確かめる):
 *   - 役が匿名の JWT・`sb_publishable_` で始まる鍵は受ける
 *   - 役が匿名でない JWT・形の壊れた JWT・`sb_secret_` の鍵・空・読めない種類は断る(要求を 1 本も送らない)
 *   - 理由の文面に、鍵も JWT の中身(役の値を含む)も入れない
 */

import { describe, expect, it } from 'vitest';
import { checkPublicKey } from '../../../../../lib/targets/supabase/exposure/public-key.js';

/** 署名を持たない形だけの JWT(役だけを変える。署名は確かめない)。 */
function jwt(payload: Record<string, unknown>): string {
  const part = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'HS256', typ: 'JWT' })}.${part(payload)}.${Buffer.from('sig').toString('base64url')}`;
}

describe('checkPublicKey', () => {
  it('役が匿名の JWT は受ける', () => {
    expect(checkPublicKey(jwt({ role: 'anon', iss: 'x' }))).toEqual({ ok: true });
  });

  it('sb_publishable_ で始まる鍵は受ける', () => {
    expect(checkPublicKey('sb_publishable_abc123')).toEqual({ ok: true });
  });

  it('役が匿名でない JWT は断る(理由に鍵も役の値も入れない)', () => {
    const key = jwt({ role: 'service_role' });
    const result = checkPublicKey(key);
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain(key);
    expect(JSON.stringify(result)).not.toContain('service_role');
    expect(result.ok === false && result.reason).toMatch(/public key/u);
  });

  it('sb_secret_ の鍵は断る(理由に鍵を入れない)', () => {
    const key = 'sb_secret_topsecretvalue';
    const result = checkPublicKey(key);
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('topsecretvalue');
  });

  it('形の壊れた JWT(段の数・base64url・JSON・role の型)は断る', () => {
    for (const bad of ['a.b', 'a.b.c.d', 'a.!!!.c', `x.${Buffer.from('not json').toString('base64url')}.y`, jwt({ role: 1 }), jwt({}), jwt({ role: 'ANON' })]) {
      expect(checkPublicKey(bad).ok, bad).toBe(false);
    }
  });

  it('空・空白・読めない種類は断る', () => {
    for (const bad of ['', '   ', 'plainkey', 'sb_other_x']) expect(checkPublicKey(bad).ok, bad).toBe(false);
  });
});
