/**
 * GraphQL の口(`/graphql/v1`)の返事の読み方。
 *
 * 答えている = 200 で `data.__typename` が文字列。答えていない = 406 の `PGRST106`(GraphQL のスキーマが出ていない)・
 * 拡張が無いことを言う固定の文面(下の `EXTENSION_ABSENT`。ローカルのスタックで実測した綴り)の 200 だけである。
 * **404 は答えていないと読まない**(この URL とこの鍵では要求が見つからなかった、までしか言えず、ゲートウェイの一般的な 404 と区別できず、実測した閉じた形でもない)。
 * **ほかの error つきの 200 は読めない**(introspection に制限がかかった生きている GraphQL は、`__typename` に error を返しても表を出しうるので、
 * 「error がある = 答えていない」にしない)。
 */

import type { GraphqlRead, ProbeAnswer } from '../../../model/product/exposure-probe-adapter.js';
import { isSchemaNotExposed } from './pgrst106.js';

/** 拡張が入っていないときに GraphQL の口が返す文面(丸ごと一致だけを「答えていない」と読む)。 */
const EXTENSION_ABSENT = 'pg_graphql extension is not enabled.';

/** 200 の本文を読む(JSON の対象でなければ null)。 */
function jsonObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** 本文が「error が 1 つで、文面が拡張の不在そのもの」だけか。 */
function isExtensionAbsent(body: Record<string, unknown>): boolean {
  const errors = body['errors'];
  if (Object.keys(body).length !== 1 || !Array.isArray(errors) || errors.length !== 1) return false;
  const only: unknown = errors[0];
  return typeof only === 'object' && only !== null && (only as Record<string, unknown>)['message'] === EXTENSION_ABSENT;
}

/**
 * GraphQL の口の返事を読む。
 *
 * @param answer `__typename` だけを聞く要求への返事
 */
export function readGraphql(answer: ProbeAnswer): GraphqlRead {
  if (isSchemaNotExposed(answer)) return { kind: 'not-served', detail: '406 PGRST106' };
  if (answer.status === 200) {
    const body = jsonObject(answer.text);
    const data = body?.['data'];
    if (typeof data === 'object' && data !== null && !Array.isArray(data) && typeof (data as Record<string, unknown>)['__typename'] === 'string') {
      return { kind: 'served', detail: '200' };
    }
    if (body !== null && isExtensionAbsent(body)) return { kind: 'not-served', detail: '200 extension not enabled' };
  }
  return { kind: 'unrecognised', reason: `unexpected answer (status ${answer.status})` };
}
