/**
 * GraphQL の口の返事の読み方(`lib/targets/supabase/exposure/graphql-verdict.ts`)のユニットテスト。
 *
 * 規約網羅(surface-spec-writing.md §本番は deploy のたびに確かめる):
 *   - 200 + `data.__typename` が文字列なら、答えている(`served`)
 *   - 406 + `PGRST106`(GraphQL のスキーマが出ていない)・拡張が無いことを言う固定の文面(実測)の 200 だけが、答えていない(`not-served`)。**404 は読めない**(2)
 *   - **ほかの error つきの 200 は読めない**(introspection の制限つきで生きている GraphQL は、`__typename` に error を返しても表を出しうる。
 *     「error がある = 答えていない」にしない)
 *   - 500・503・401・JSON でない本文・形の違う `data` は読めない(`unrecognised`)
 */

import { describe, expect, it } from 'vitest';
import { readGraphql } from '../../../../../lib/targets/supabase/exposure/graphql-verdict.js';

describe('readGraphql', () => {
  it('200 + data.__typename が文字列なら答えている', () => {
    expect(readGraphql({ status: 200, text: '{"data": {"__typename": "Query"}}' })).toMatchObject({ kind: 'served' });
  });

  it('406 + PGRST106 は答えていない', () => {
    expect(readGraphql({ status: 406, text: JSON.stringify({ code: 'PGRST106', hint: 'Only the following schemas are exposed: api' }) })).toMatchObject({ kind: 'not-served' });
  });

  it('404 は「答えていない」と読まない(この URL とこの鍵では要求が見つからなかった、までしか言えず、ゲートウェイの一般的な 404 とも区別できない。実測した閉じた形でもない)', () => {
    expect(readGraphql({ status: 404, text: '' }).kind).toBe('unrecognised');
    expect(readGraphql({ status: 404, text: '{"message":"no Route matched"}' }).kind).toBe('unrecognised');
  });

  it('拡張が無いことを言う固定の文面(200・data なし)は答えていない', () => {
    expect(readGraphql({ status: 200, text: '{"errors": [{"message": "pg_graphql extension is not enabled."}]}' })).toMatchObject({ kind: 'not-served' });
  });

  it('data が null で別の error の 200 は読めない(error があるだけでは「答えていない」にしない)', () => {
    expect(readGraphql({ status: 200, text: '{"data": null, "errors": [{"message": "introspection is limited"}]}' }).kind).toBe('unrecognised');
    expect(readGraphql({ status: 200, text: '{"errors": [{"message": "something else"}]}' }).kind).toBe('unrecognised');
  });

  it('固定の文面を含んでも、ほかの error が混じる・複数ならば読めない(文面は丸ごと一致だけ)', () => {
    expect(readGraphql({ status: 200, text: '{"errors": [{"message": "pg_graphql extension is not enabled."}, {"message": "other"}]}' }).kind).toBe('unrecognised');
    expect(readGraphql({ status: 200, text: '{"errors": [{"message": "x pg_graphql extension is not enabled. y"}]}' }).kind).toBe('unrecognised');
  });

  it('__typename が文字列でない・data の形が違う 200 は読めない', () => {
    expect(readGraphql({ status: 200, text: '{"data": {"__typename": 1}}' }).kind).toBe('unrecognised');
    expect(readGraphql({ status: 200, text: '{"data": []}' }).kind).toBe('unrecognised');
    expect(readGraphql({ status: 200, text: '{}' }).kind).toBe('unrecognised');
  });

  it('500・503・401・403・3xx・JSON でない本文は読めない', () => {
    for (const status of [301, 401, 403, 500, 503]) expect(readGraphql({ status, text: '{}' }).kind, `status ${status}`).toBe('unrecognised');
    expect(readGraphql({ status: 200, text: 'not json' }).kind).toBe('unrecognised');
  });

  it('406 でも PGRST106 でなければ読めない', () => {
    expect(readGraphql({ status: 406, text: '{"code":"PGRST999"}' }).kind).toBe('unrecognised');
  });
});
