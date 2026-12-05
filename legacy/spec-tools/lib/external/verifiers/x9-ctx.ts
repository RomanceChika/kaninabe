/**
 * X9(同期の書き込みの接地。ADR-0025)の下位の部品が共有する文脈と指摘の組み立て。
 * 責務は「1 行ぶんの検査の入れ物」に閉じる(検査の本体は `x9-user-sync.ts` と `x9-timing.ts`)。
 */

import type { SpecModel } from '../../model/types.js';
import type { ActionSpecModel } from '../../model/trace/types.js';
import type { Finding } from '../../kernel/finding.js';
import type { CatalogInput } from '../../kernel/input-state.js';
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
