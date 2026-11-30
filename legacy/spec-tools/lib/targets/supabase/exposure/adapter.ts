/**
 * 公開面の問い合わせの、Supabase の後段が持つ部分(要求の形と返事の読み方)。コアの判定(`lib/gates/exposure-probe.ts`)は
 * `ExposureProbeAdapter` の型だけを読み、この値を選ぶのは組み立ての根(`cli/check-exposure.ts`)だけである。
 */

import type { ExposureProbeAdapter } from '../../../model/product/exposure-probe-adapter.js';
import { readGraphql } from './graphql-verdict.js';
import { readDirect, readSchemas } from './pgrst106.js';
import { checkPublicKey } from './public-key.js';
import { DIRECT_SCHEMAS, directSchemaRequest, graphqlRequest, listSchemasRequest } from './requests.js';

/** Supabase のデータ API(PostgREST + GraphQL)への問い合わせ。 */
export const SUPABASE_EXPOSURE_ADAPTER: ExposureProbeAdapter = {
  checkKey: checkPublicKey,
  listSchemasRequest,
  readSchemas,
  directSchemas: DIRECT_SCHEMAS,
  directSchemaRequest,
  readDirect,
  graphqlRequest,
  readGraphql,
};
