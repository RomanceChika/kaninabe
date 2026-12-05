/**
 * 同期の外部書き込み(`invocation: user_sync`。ADR-0025)の**予約の表の CHECK 制約**(純関数)。
 *
 * 掃除は期限の列(`reconcile_field` / `expires_field`)で走査するので、`pending` の行でどちらかが null だと走査に拾われず永久に残る。
 * 宣言(両方の列が実在し、`*_after_ms` が正の整数)は X9 が見て、**実体はこの制約が表で持つ**(X9 (i))。
 * 予約を作る書き込みが DB の時計と宣言の `*_after_ms` から値を入れるので、`pending` の行は必ず満たす。
 */

import type { FieldDef } from '../model/types.js';
import type { UserSyncReservation } from '../model/external/types.js';
import type { DdlCheck } from './ddl-plan.js';
import { sqlLiteral } from './guard-to-sql.js';

/** 制約名の接尾辞(`{表}_pending_deadlines`)。 */
export const PENDING_DEADLINES_SUFFIX = 'pending_deadlines';

/** `{entity}.{列}` の列名(別の entity を指すものは null)。 */
function columnOf(reservation: UserSyncReservation, ref: string): string | null {
  const [entity = '', ...rest] = ref.split('.');
  return entity === reservation.entity && rest.length > 0 ? rest.join('.') : null;
}

/**
 * 予約の表に付ける CHECK(`pending` の行は `reconcile_field` と `expires_field` が null でない)。
 *
 * @param table 表名
 * @param fields 予約の entity の欄(state 型の欄を引く)
 * @param reservation 連携の行の `reservation`
 * @returns CHECK 1 本の計画。列や state の欄が引けないときは null(宣言の不備は X9 が名指す)
 */
export function pendingDeadlinesCheck(table: string, fields: readonly FieldDef[], reservation: UserSyncReservation): DdlCheck | null {
  const stateField = fields.find((field) => field.type.kind === 'state');
  const reconcile = columnOf(reservation, reservation.reconcileField);
  const expires = columnOf(reservation, reservation.expiresField);
  if (stateField === undefined || reconcile === null || expires === null) return null;
  return {
    name: `${table}_${PENDING_DEADLINES_SUFFIX}`,
    expression: `((${stateField.name} <> ${sqlLiteral(reservation.pending)}::text) OR ((${reconcile} IS NOT NULL) AND (${expires} IS NOT NULL)))`,
    invariant: null,
  };
}
