/**
 * 出ているスキーマの一覧と、スキーマを名指しで尋ねた返事の読み方(`lib/targets/supabase/exposure/pgrst106.ts`)のユニットテスト。
 *
 * 規約網羅(surface-spec-writing.md §本番は deploy のたびに確かめる):
 *   - 一覧は 406 + `PGRST106` の `hint`(現行の綴り)か `message`(古い綴り)から読む。1 つでも 3 つでも読める
 *   - 識別子でない名前・空の一覧・別の code・JSON でない本文・406 以外の状態は**読めない**(`unrecognised`。出ていないとは読まない)
 *   - 200 は一覧ではない(`ok` に倒さない)
 *   - 名指しの尋ね方: 406 + `PGRST106` は外へ出ていない・200 は出ている・それ以外は読めない
 *   - 読めない理由の文面に、本文の中身を入れない
 */

import { describe, expect, it } from 'vitest';
import { readDirect, readSchemas } from '../../../../../lib/targets/supabase/exposure/pgrst106.js';

const hint = (list: string): string => JSON.stringify({ code: 'PGRST106', details: null, hint: `Only the following schemas are exposed: ${list}`, message: 'Invalid schema: x' });
const legacy = (list: string): string => JSON.stringify({ code: 'PGRST106', details: null, hint: null, message: `The schema must be one of the following: ${list}` });

describe('readSchemas', () => {
  it('現行の綴り(hint)から 1 つのスキーマを読む', () => {
    expect(readSchemas({ status: 406, text: hint('api') })).toMatchObject({ kind: 'schemas', schemas: ['api'] });
  });

  it('古い綴り(message)から読む', () => {
    expect(readSchemas({ status: 406, text: legacy('api') })).toMatchObject({ kind: 'schemas', schemas: ['api'] });
  });

  it('3 つのスキーマを全部読む(先頭だけを採らない)', () => {
    expect(readSchemas({ status: 406, text: hint('api, public, graphql_public') })).toMatchObject({ kind: 'schemas', schemas: ['api', 'public', 'graphql_public'] });
    expect(readSchemas({ status: 406, text: legacy('api, public, graphql_public') })).toMatchObject({ kind: 'schemas', schemas: ['api', 'public', 'graphql_public'] });
  });

  it('識別子でない名前が 1 つでもあれば読めない(本文は理由に入れない)', () => {
    const answer = readSchemas({ status: 406, text: hint('api, bad name;drop') });
    expect(answer.kind).toBe('unrecognised');
    expect(JSON.stringify(answer)).not.toContain('bad name');
  });

  it('コロンの後ろが空なら読めない', () => {
    expect(readSchemas({ status: 406, text: hint('') }).kind).toBe('unrecognised');
  });

  it('別の code の 406 は読めない', () => {
    expect(readSchemas({ status: 406, text: JSON.stringify({ code: 'PGRST107', hint: 'Only the following schemas are exposed: api' }) }).kind).toBe('unrecognised');
  });

  it('JSON でない本文・空の本文は読めない', () => {
    expect(readSchemas({ status: 406, text: '<html>nope</html>' }).kind).toBe('unrecognised');
    expect(readSchemas({ status: 406, text: '' }).kind).toBe('unrecognised');
  });

  it('406 以外の状態は、本文が一覧の形でも読めない(200 を「余分なし」と読まない)', () => {
    for (const status of [200, 301, 401, 403, 404, 500, 503]) {
      expect(readSchemas({ status, text: hint('api') }).kind, `status ${status}`).toBe('unrecognised');
    }
  });

  it('hint にも message にも一覧が無ければ読めない', () => {
    expect(readSchemas({ status: 406, text: JSON.stringify({ code: 'PGRST106', hint: null, message: 'Invalid schema: x' }) }).kind).toBe('unrecognised');
  });
});

describe('readDirect', () => {
  it('406 + PGRST106 は外へ出ていない', () => {
    expect(readDirect({ status: 406, text: hint('api') })).toMatchObject({ kind: 'not-exposed' });
  });

  it('200 は外へ出ている', () => {
    expect(readDirect({ status: 200, text: '{"swagger":"2.0"}' })).toMatchObject({ kind: 'exposed' });
  });

  it('それ以外(別の code の 406・401・404・500・503)は読めない', () => {
    expect(readDirect({ status: 406, text: JSON.stringify({ code: 'PGRST999' }) }).kind).toBe('unrecognised');
    for (const status of [301, 401, 403, 404, 500, 503]) expect(readDirect({ status, text: '{}' }).kind, `status ${status}`).toBe('unrecognised');
  });
});
