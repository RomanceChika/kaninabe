/**
 * X9(同期の書き込みの接地。ADR-0025)の下位の部品が共有する文脈と指摘の組み立て。
 * 責務は「1 行ぶんの検査の入れ物」に閉じる(検査の本体は `x9-user-sync.ts` と `x9-timing.ts`)。
 */

import type { SpecModel } from '../../model/types.js';
import type { ActionSpec, ActionSpecModel } from '../../model/trace/types.js';
import type { Finding } from '../../kernel/finding.js';
import type { CatalogInput, UnusableInput } from '../../kernel/input-state.js';
import type { DataTableSpecModel } from '../../model/data/types.js';
import type { JobCatalogSpec } from '../../model/job/types.js';
import type { ExternalCatalogSpec, UserSyncIntegrationDecl } from '../../model/external/types.js';

/** この検証器の ID。 */
export const VERIFIER_ID = 'X9';

/** X9 が引く action_spec(入力の状態は呼び口が `null` で言う)。 */
export type UserSyncActions = ActionSpecModel;

/** X9 の入力。 */
export interface UserSyncInput {
  /** 外部連携カタログ(X0 を通ったもの)。 */
  readonly catalog: ExternalCatalogSpec;
  /** entity / state / access / invariants。 */
  readonly domain: SpecModel;
  /**
   * 予約を作る action_spec の `owner` / `input`(owner_field の接地)。**null は読めていない**(呼び口が action_spec の入力の状態を見て、
   * 未選択・阻害のとき null を渡す。X9 はその判定だけ出さない)。
   */
  readonly actions: UserSyncActions | null;
  /** 掃除の 2 本の job(実在・fires・due_from・cron)。未選択は「job は無い」・阻害は分からない(その判定だけ出さない)。 */
  readonly jobs: CatalogInput<JobCatalogSpec>;
  /** action_spec が使えない(`actions` が null)理由(呼び口が知っていれば。省略は「読み込まれていない」)。 */
  readonly actionsUnusable?: UnusableInput;
  /**
   * テーブル仕様の入力の状態((i) の手書きの DDL の予約の表を見る)。**必須**: 未選択・阻害のときはその判定を出さず、`userSyncGaps` が見ていないことを名指す。
   */
  readonly dataTables: CatalogInput<DataTableSpecModel>;
}

/** 検査 1 行分の文脈。 */
export interface Ctx {
  readonly row: UserSyncIntegrationDecl;
  readonly input: UserSyncInput;
  readonly findings: Finding[];
}

/** X9 の指摘を足す。 */
export function report(ctx: Ctx, message: string, suggestion: string, counterexample: Record<string, string> = {}): void {
  ctx.findings.push({
    verifier: VERIFIER_ID,
    severity: 'error',
    message: `連携 ${ctx.row.id}: ${message}`,
    location: ctx.row.location,
    suggestion,
    counterexample: { integration: ctx.row.id, ...counterexample },
  });
}

/** `{entity}.{列}` の列名を返す(entity が予約の entity でなければ null)。 */
export function columnOf(ctx: Ctx, ref: string): string | null {
  const [entity = '', ...rest] = ref.split('.');
  return entity === ctx.row.reservation.entity && rest.length > 0 ? rest.join('.') : null;
}

/** 予約の entity の集約名(無ければ null)。 */
export function aggregateOf(ctx: Ctx): string | null {
  const { entity } = ctx.row.reservation;
  for (const [aggregate, specs] of ctx.input.domain.aggregates) {
    if (specs.entity !== undefined && (specs.entity.entity === entity || aggregate === entity)) return aggregate;
  }
  return null;
}

/** 予約を作る(この連携を `external` で指す)action_spec。 */
export function creatingActions(ctx: Ctx): readonly ActionSpec[] {
  return (ctx.input.actions?.actions ?? []).filter((spec) => spec.external === ctx.row.id);
}
