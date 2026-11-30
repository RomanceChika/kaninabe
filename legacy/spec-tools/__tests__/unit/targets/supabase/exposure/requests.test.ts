/**
 * 公開面の問い合わせの要求の形(`lib/targets/supabase/exposure/requests.ts` と `adapter.ts`)のユニットテスト。
 *
 * 規約網羅(surface-spec-writing.md §本番は deploy のたびに確かめる):
 *   - 一覧の要求は `GET /rest/v1/` + 存在しないスキーマの `Accept-Profile` + 鍵の見出しだけ(`Authorization` は送らない)
 *   - 名指しの要求は同じ形で、スキーマの名前だけが違う
 *   - GraphQL の要求は `POST /graphql/v1` + JSON + `__typename` だけを聞く本文
 *   - 名指しで尋ねるスキーマは `public` で、鍵の見出しのほかに利用者の資格を送らない
 */

import { describe, expect, it } from 'vitest';
import { SUPABASE_EXPOSURE_ADAPTER } from '../../../../../lib/targets/supabase/exposure/adapter.js';

describe('SUPABASE_EXPOSURE_ADAPTER の要求', () => {
  const key = 'sb_publishable_testkey';

  it('一覧の要求: GET /rest/v1/ + 存在しないスキーマ + 鍵だけ', () => {
    const request = SUPABASE_EXPOSURE_ADAPTER.listSchemasRequest(key);
    expect(request.method).toBe('GET');
    expect(request.path).toBe('/rest/v1/');
    expect(request.headers['Accept-Profile']).toBe('kaninabe_exposure_probe_absent');
    expect(request.headers['apikey']).toBe(key);
    expect(Object.keys(request.headers).map((name) => name.toLowerCase())).not.toContain('authorization');
    expect(request.body).toBeUndefined();
  });

  it('名指しの要求: スキーマの名前だけが違い、尋ねる名前は public', () => {
    expect(SUPABASE_EXPOSURE_ADAPTER.directSchemas).toEqual(['public']);
    const request = SUPABASE_EXPOSURE_ADAPTER.directSchemaRequest('public', key);
    expect(request).toMatchObject({ method: 'GET', path: '/rest/v1/' });
    expect(request.headers['Accept-Profile']).toBe('public');
    expect(request.headers['apikey']).toBe(key);
    expect(Object.keys(request.headers).map((name) => name.toLowerCase())).not.toContain('authorization');
  });

  it('GraphQL の要求: POST /graphql/v1 + JSON + __typename だけ', () => {
    const request = SUPABASE_EXPOSURE_ADAPTER.graphqlRequest(key);
    expect(request.method).toBe('POST');
    expect(request.path).toBe('/graphql/v1');
    expect(request.headers['Content-Type']).toBe('application/json');
    expect(request.headers['apikey']).toBe(key);
    expect(JSON.parse(request.body ?? '')).toEqual({ query: 'query { __typename }' });
    expect(Object.keys(request.headers).map((name) => name.toLowerCase())).not.toContain('authorization');
  });
});
