/**
 * X9 の追加の規則(`x9-user-sync.ts` が呼ぶ下位の部品。責務は予約の event の役割・守る列・全体の条件の接地に閉じる)。
 *
 *   - (b) 4 つの event は互いに異なり、`to` が `pending` でなく、`fail` / `expire` の `to` は uniqueness の `where` の state の外
 *   - (g) 人間のロールの event が守る列(確定 / 失敗 / 期限切れ / 回収の event 自身が書く列を含む)を `records_time` / `records_actor` / `clears` で書かない
 *   - (i) 手書きの DDL(`ddl_migration` が無い)の予約の表は、第 2 部(PR B)が check 制約を置く先が無いのでエラー
 *   - (k) 1 つの予約の entity に `user_sync` の行は高々 1 本・読み込んだ action_spec に行を指す作成の action_spec が 1 本以上
 */

import { inputValue } from '../../kernel/input-state.js';
import { systemRoleId } from '../../model/role-hierarchy.js';
import { isHumanRole, listEvents } from '../../semantics/domain-index.js';
import type { UserSyncIntegrationDecl } from '../../model/external/types.js';
import { aggregateOf, creatingActions, report, type Ctx } from './x9-ctx.js';
import { guardedColumns } from './x9-writes.js';

/**
 * `where` が `state in [...]` の形のとき、その状態の並び。補集合の形 `state not in [...]` は、状態機械の state(`allStates`)が分かっているときだけ
 * 残りの state の並びとして読む。他の形は null。
 */
export function whereStates(where: string, entity: string, allStates: readonly string[] | null = null): readonly string[] | null {
  const match = /^\s*(?:([a-z][a-z0-9_]*)\.)?state\s+(not\s+)?in\s*\[([^\]]*)\]\s*$/u.exec(where);
  if (match === null || (match[1] !== undefined && match[1] !== entity)) return null;
  const listed = (match[3] ?? '').split(',').map((state) => state.trim()).filter((state) => state !== '');
  if (match[2] === undefined) return listed;
  return allStates === null ? null : allStates.filter((state) => !listed.includes(state));
}

/** 予約の event(`confirm`)が属する状態機械の state(引けなければ null)。 */
export function reservationStates(ctx: Ctx): readonly string[] | null {
  const entry = listEvents(ctx.input.domain).find((candidate) => candidate.id === ctx.row.reservation.confirm);
  return entry?.machine.states ?? null;
}

/** confirm の遷移の行き先(`confirmed` に当たる state)。 */
export function confirmedState(ctx: Ctx): string {
  const entry = listEvents(ctx.input.domain).find((candidate) => candidate.id === ctx.row.reservation.confirm);
  return entry?.event.to ?? 'confirmed';
}

/** 業務キーの uniqueness(`keys` に主キー `id` を含む鍵は数えない)の不変条件の id と where。 */
export function businessUniqueness(ctx: Ctx): readonly { readonly id: string; readonly where: string | undefined }[] {
  const aggregate = aggregateOf(ctx);
  if (aggregate === null) return [];
  const invariants = ctx.input.domain.aggregates.get(aggregate)?.invariants?.invariants ?? [];
  return invariants.flatMap((invariant) =>
    invariant.formal?.kind === 'uniqueness' && !invariant.formal.keys.includes('id') ? [{ id: invariant.id, where: invariant.formal.where }] : [],
  );
}

/** (b) 4 つの event の別々・`to` が pending でない・fail / expire が枠を開ける。 */
export function checkEventRoles(ctx: Ctx): void {
  const r = ctx.row.reservation;
  const all = listEvents(ctx.input.domain);
  const refs = [['confirm', r.confirm], ['fail', r.fail], ['expire', r.expire], ['recover', r.recover]] as const;
  const seen = new Map<string, string>();
  for (const [key, ref] of refs) {
    const earlier = seen.get(ref);
    if (earlier !== undefined) {
      report(ctx, `reservation.${key} と reservation.${earlier} が同じ event ${ref} を指しています(confirm / fail / expire / recover は互いに異なる 4 つの event)`, `reservation.${key} に別の event を書く(役ごとに遷移を分ける)`, { event: ref });
    } else seen.set(ref, key);
  }
  const open = new Set<string>([r.pending, confirmedState(ctx)]);
  for (const candidate of businessUniqueness(ctx)) {
    for (const state of candidate.where === undefined ? [] : (whereStates(candidate.where, r.entity, reservationStates(ctx)) ?? [])) open.add(state);
  }
  for (const [key, ref] of refs) {
    const entry = all.find((candidate) => candidate.id === ref);
    if (entry === undefined) continue;
    if (entry.event.to === r.pending) {
      report(ctx, `${ref} は reservation.${key} ですが、to が ${r.pending} です(${r.pending} へ戻る遷移は枠を開けも閉じもしない)`, `${ref} の to を ${r.pending} 以外にする`, { event: ref, to: entry.event.to });
    } else if ((key === 'fail' || key === 'expire') && open.has(entry.event.to)) {
      report(ctx, `${ref} は reservation.${key} ですが、to が ${entry.event.to} で uniqueness の where の state です(枠が開きません)`, `${ref} の to を uniqueness の where の外の state(例: failed)にする`, { event: ref, to: entry.event.to });
    }
  }
}

/** (g) 人間のロールの event が、守る列を records_time / records_actor / clears で書かない。 */
export function checkHumanEvents(ctx: Ctx): void {
  const aggregate = aggregateOf(ctx);
  if (aggregate === null) return;
  const r = ctx.row.reservation;
  const guarded = new Set(guardedColumns(ctx, true).keys());
  const system = systemRoleId(ctx.input.domain.roles.roles);
  for (const entry of listEvents(ctx.input.domain)) {
    if (entry.aggregate !== aggregate || !entry.event.by.some((role) => isHumanRole(role, system))) continue;
    const writes: readonly (readonly [string, readonly string[] | undefined])[] = [
      ['records_time', entry.event.recordsTime],
      ['records_actor', entry.event.recordsActor],
      ['clears', entry.event.clears],
    ];
    for (const [how, columns] of writes) {
      for (const column of (columns ?? []).filter((candidate) => guarded.has(candidate))) {
        report(
          ctx,
          `${r.entity}.${column} を人間のロールの event ${entry.id} が ${how} で書きます(予約の event と人間の event で同じ列を共有できない。結果の欄・期限の列・取り残しの記録の欄・確定 / 失敗 / 期限切れ / 回収が書く列は system だけが書く)`,
          `${entry.id} の ${how} から ${column} を外す(生成された external の段と掃除だけが system として書く)`,
          { event: entry.id, column: `${r.entity}.${column}` },
        );
      }
    }
  }
}

/** (i) 手書きの DDL(`ddl_migration` が無い)の予約の表は、第 2 部が check 制約を生成して置く先が無いのでエラー。 */
export function checkTables(ctx: Ctx): void {
  const tables = inputValue(ctx.input.dataTables);
  for (const table of tables?.tables ?? []) {
    if (table.entity !== ctx.row.reservation.entity || table.ddlMigration !== undefined) continue;
    report(
      ctx,
      `予約の表 ${table.table} に ddl_migration がありません(手書きの DDL の表には、第 2 部で生成する pending の期限の check 制約を置けない)`,
      `${table.table} の data_table に ddl_migration を宣言し、DDL を生成物にする`,
      { table: table.table },
    );
  }
}

/** (k) 全体の条件。 */
export function checkWhole(ctx: Ctx, rows: readonly UserSyncIntegrationDecl[]): void {
  const first = rows.find((candidate) => candidate.reservation.entity === ctx.row.reservation.entity);
  if (first !== undefined && first.id !== ctx.row.id) {
    report(ctx, `予約の entity ${ctx.row.reservation.entity} に user_sync の行が ${first.id} と ${ctx.row.id} の 2 本あります(予約の行の持ち主が 2 つになる)`, '1 つの予約の entity に user_sync の行は 1 本だけにする', { entity: ctx.row.reservation.entity });
  }
  if (ctx.input.actions !== null && creatingActions(ctx).length === 0) {
    report(ctx, `この行を external: で指す作成の action_spec が 1 本もありません(owner / input の検査が空振りする)`, `予約を作る action_spec に "external: ${ctx.row.id}" を書く`, {});
  }
}
