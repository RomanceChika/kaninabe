/**
 * データ API(PostgREST)の `PGRST106`(外へ出ていないスキーマの指定)の返事の読み方。
 *
 * 出ているスキーマの一覧は、存在しないスキーマを名指しした要求への 406 が返す(`hint` が現行の綴り・`message` が古い綴り)。
 * **読めない形はすべて `unrecognised`**(「出ていない」「余分は無い」とは読まない)。理由は固定の語と状態の数字だけで、本文は入れない。
 */

import type { DirectRead, ProbeAnswer, SchemasRead } from '../../../model/product/exposure-probe-adapter.js';

/** 一覧の見出し(現行: `hint`)。 */
const CURRENT_FORM = /^Only the following schemas are exposed: (.+)$/u;
/** 一覧の見出し(古い綴り: `message`)。 */
const LEGACY_FORM = /^The schema must be one of the following: (.+)$/u;
/** スキーマ名の形(小文字の識別子)。 */
const SCHEMA_NAME = /^[a-z_][a-z0-9_$]*$/u;

/** 本文を JSON の対象として読む(対象でなければ null)。 */
function bodyOf(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** 読めなかった返事の理由(状態の数字だけ)。 */
function unexpected(answer: ProbeAnswer): { readonly kind: 'unrecognised'; readonly reason: string } {
  return { kind: 'unrecognised', reason: `unexpected answer (status ${answer.status})` };
}

/** 406 で `code` が `PGRST106` の返事か。 */
export function isSchemaNotExposed(answer: ProbeAnswer): boolean {
  return answer.status === 406 && bodyOf(answer.text)?.['code'] === 'PGRST106';
}

/**
 * 出ているスキーマの一覧を読む。
 *
 * @param answer 存在しないスキーマを名指しした要求への返事
 */
export function readSchemas(answer: ProbeAnswer): SchemasRead {
  if (!isSchemaNotExposed(answer)) return unexpected(answer);
  const body = bodyOf(answer.text);
  for (const [field, form] of [['hint', CURRENT_FORM], ['message', LEGACY_FORM]] as const) {
    const value = body?.[field];
    const listed = typeof value === 'string' ? form.exec(value)?.[1] : undefined;
    if (listed === undefined) continue;
    const names = listed.split(', ');
    if (names.every((name) => SCHEMA_NAME.test(name))) return { kind: 'schemas', schemas: names, detail: '406 PGRST106' };
    return { kind: 'unrecognised', reason: 'the schema list has a name that is not an identifier' };
  }
  return { kind: 'unrecognised', reason: 'the answer does not list the exposed schemas' };
}

/**
 * スキーマを名指しで尋ねた返事を読む(外へ出ていない = 406 + `PGRST106`・出ている = 200)。
 *
 * @param answer 名指しの要求への返事
 */
export function readDirect(answer: ProbeAnswer): DirectRead {
  if (isSchemaNotExposed(answer)) return { kind: 'not-exposed', detail: '406 PGRST106' };
  if (answer.status === 200) return { kind: 'exposed', detail: '200' };
  return unexpected(answer);
}
