/**
 * X9 (g): 結果の欄・取り残しの記録の欄・期限の欄を、利用者が書けない(偽れない)こと。
 *
 *   - 人間のロールの `writes` の規則が、結果の欄(`result_fields`)・`checked_field` / `released_field` / `inflight_field`・
 *     期限の列(`reconcile_field` / `expires_field`)を含まない
 *   - 予約を作る action_spec の `input` に、結果の欄と期限の列(`reconcile_field` / `expires_field` / `inflight_field`)が無い
 */

import { systemRoleId } from '../../model/role-hierarchy.js';
import { isHumanRole } from '../../semantics/domain-index.js';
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

/** (g) 結果の欄・取り残しの記録の欄・期限の欄を書ける人間のロールの規則が無い。 */
export function checkHumanWrites(ctx: Ctx): void {
  const aggregate = aggregateOf(ctx);
  if (aggregate === null) return;
  const r = ctx.row.reservation;
  const guarded = columnsOf(ctx, [...r.resultFields, r.checkedField, r.releasedField, r.inflightField, r.reconcileField, r.expiresField]);
  const system = systemRoleId(ctx.input.domain.roles.roles);
  for (const rule of ctx.input.domain.aggregates.get(aggregate)?.access?.writes ?? []) {
    if (!isHumanRole(rule.by, system)) continue;
    for (const column of rule.fields.filter((field) => guarded.has(field))) {
      report(
        ctx,
        `${r.entity}.${column} を人間のロール ${rule.by} が書けます(access_spec の writes)。結果の欄・取り残しの記録の欄・期限の欄は system だけが書く`,
        `${r.entity} の writes から ${rule.by} の ${column} を外す(生成された external の段と掃除だけが system として書く)`,
        { column: `${r.entity}.${column}`, role: rule.by },
      );
    }
  }
}

/** (g) 予約を作る action_spec の input に結果の欄・期限の欄が無い(利用者が結果や期限を偽れない)。 */
export function checkInputFields(ctx: Ctx): void {
  const r = ctx.row.reservation;
  const guarded = columnsOf(ctx, [...r.resultFields, r.reconcileField, r.expiresField, r.inflightField]);
  for (const spec of creatingActions(ctx)) {
    for (const ref of spec.input) {
      const column = columnOf(ctx, ref.raw);
      if (column === null || !guarded.has(column)) continue;
      report(
        ctx,
        `${spec.handles.raw} の input に ${ref.raw} があります(結果の欄・期限の欄を利用者が渡せて、結果や期限を偽れてしまう)`,
        `input から ${column} を外す(結果の欄は確定が、期限の列は作成の書き込みが DB の時計から入れる)`,
        { action: spec.handles.raw, column: ref.raw },
      );
    }
  }
}
