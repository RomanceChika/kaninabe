/**
 * X9 (g): 結果の欄・取り残しの記録の欄・期限の欄を、利用者が書けない(偽れない)こと。
 *
 *   - 人間のロールの `writes` の規則が、結果の欄(`result_fields`)・`checked_field` / `released_field` / `inflight_field`・
 *     期限の列(`reconcile_field` / `expires_field`)を含まない
 *   - 予約を作る action_spec の `input` に、結果の欄・期限の列(`reconcile_field` / `expires_field` / `inflight_field`)・`checked_field` / `released_field`・
 *     **4 つの event(confirm / fail / expire / recover)自身が書く列**(`records_time` / `records_actor` / `clears` の対象。`confirmed_at` など)が無い
 *   - 予約の event と人間の event で**同じ列を共有しない**(`updated_at` のような列を両方が `records_time` で書く形は、
 *     守る列を人間の event が書くことになるので `checkHumanEvents` が落とす)
 */

import { systemRoleId } from '../../model/role-hierarchy.js';
import { isHumanRole, listEvents } from '../../semantics/domain-index.js';
import { aggregateOf, columnOf, creatingActions, report, type Ctx } from './x9-ctx.js';

/** 列の参照(`{entity}.{列}`)から、予約の entity の列名を引く(他の entity は除く)。 */
function columnsOf(ctx: Ctx, refs: readonly string[]): Map<string, string> {
  const columns = new Map<string, string>();
  for (const ref of refs) {
    const column = columnOf(ctx, ref);
    if (column !== null) columns.set(column, ref);
  }
  return columns;
}

/**
 * 守る列(予約の entity の列名 → 参照)。結果の欄・期限の列・取り残しの記録の欄。`withEventWrites` なら、
 * `confirm` / `fail` / `expire` / `recover` の event 自身が書く列(`records_time` / `records_actor` / `clears`)も含める
 * (人間が書けると、確定や失敗の記録を利用者が動かせる)。
 */
export function guardedColumns(ctx: Ctx, withEventWrites: boolean): Map<string, string> {
  const r = ctx.row.reservation;
  const guarded = columnsOf(ctx, [...r.resultFields, r.checkedField, r.releasedField, r.inflightField, r.reconcileField, r.expiresField]);
  if (!withEventWrites) return guarded;
  const refs = new Set([r.confirm, r.fail, r.expire, r.recover]);
  for (const entry of listEvents(ctx.input.domain)) {
    if (!refs.has(entry.id)) continue;
    for (const column of [...(entry.event.recordsTime ?? []), ...(entry.event.recordsActor ?? []), ...(entry.event.clears ?? [])]) {
      if (!guarded.has(column)) guarded.set(column, `${r.entity}.${column}`);
    }
  }
  return guarded;
}

/** (g) 結果の欄・取り残しの記録の欄・期限の欄・確定などが書く列を書ける人間のロールの規則が無い。 */
export function checkHumanWrites(ctx: Ctx): void {
  const aggregate = aggregateOf(ctx);
  if (aggregate === null) return;
  const r = ctx.row.reservation;
  const guarded = guardedColumns(ctx, true);
  const system = systemRoleId(ctx.input.domain.roles.roles);
  for (const rule of ctx.input.domain.aggregates.get(aggregate)?.access?.writes ?? []) {
    if (!isHumanRole(rule.by, system)) continue;
    for (const column of rule.fields.filter((field) => guarded.has(field))) {
      report(
        ctx,
        `${r.entity}.${column} を人間のロール ${rule.by} が書けます(access_spec の writes)。結果の欄・取り残しの記録の欄・期限の欄・確定 / 失敗 / 期限切れ / 回収が書く列は system だけが書く`,
        `${r.entity} の writes から ${rule.by} の ${column} を外す(生成された external の段と掃除だけが system として書く)`,
        { column: `${r.entity}.${column}`, role: rule.by },
      );
    }
  }
}

/** (g) 予約を作る action_spec の input に結果の欄・期限の欄が無い(利用者が結果や期限を偽れない)。 */
export function checkInputFields(ctx: Ctx): void {
  const guarded = guardedColumns(ctx, true);
  for (const spec of creatingActions(ctx)) {
    for (const ref of spec.input) {
      const column = columnOf(ctx, ref.raw);
      if (column === null || !guarded.has(column)) continue;
      report(
        ctx,
        `${spec.handles.raw} の input に ${ref.raw} があります(結果の欄・期限の欄・4 つの event が書く列を利用者が渡せて、結果や期限や確定の記録を偽れてしまう)`,
        `input から ${column} を外す(結果の欄・確定 / 失敗 / 期限切れ / 回収が書く列は生成された external の段と掃除が、期限の列は作成の書き込みが DB の時計から入れる)`,
        { action: spec.handles.raw, column: ref.raw },
      );
    }
  }
}
