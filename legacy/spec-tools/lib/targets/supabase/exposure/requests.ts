/**
 * データ API への問い合わせの要求の形(データとして持つ。送るのは `lib/gates/exposure-probe.ts`)。
 *
 * 送る見出しは鍵(`apikey`)だけで、`Authorization` は送らない(匿名の役で動く。旧い形の鍵でも新しい形の鍵でも同じ)。
 * 一覧を引き出すスキーマの名前は、存在してはならない定数である(存在すれば一覧ではなく表が返る)。
 */

import type { ProbeRequest } from '../../../model/product/exposure-probe-adapter.js';

/** 存在しないスキーマの名前(一覧を引き出す)。 */
export const ABSENT_SCHEMA = 'kaninabe_exposure_probe_absent';

/** 外へ出ていてはならないスキーマで、宣言の集合に無いものを名指しで尋ねる(既定のスキーマ)。 */
export const DIRECT_SCHEMAS: readonly string[] = ['public'];

/** スキーマを指定して API の根を読む要求。 */
function profileRequest(schema: string, key: string): ProbeRequest {
  return { method: 'GET', path: '/rest/v1/', headers: { apikey: key, 'Accept-Profile': schema } };
}

/** 出ているスキーマの一覧を引き出す要求。 */
export function listSchemasRequest(key: string): ProbeRequest {
  return profileRequest(ABSENT_SCHEMA, key);
}

/** スキーマを名指しで尋ねる要求。 */
export function directSchemaRequest(schema: string, key: string): ProbeRequest {
  return profileRequest(schema, key);
}

/** GraphQL の口に `__typename` だけを聞く要求。 */
export function graphqlRequest(key: string): ProbeRequest {
  return {
    method: 'POST',
    path: '/graphql/v1',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'query { __typename }' }),
  };
}
