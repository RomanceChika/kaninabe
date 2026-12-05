/**
 * external_spec の同期の外部書き込み(`invocation: user_sync`。ADR-0025)のモデル型。
 *
 * 利用者の操作の中で外部に 1 つ物を作り、結果を同じ応答で返す形。外部の呼び出しはドメインの書き込みと同じ
 * トランザクションに入らないので、予約の行・掃除・外部の約束(contract)・確かめの口(reconcile_port)をひと組で必須にする。
 * 列と event の参照は YAML どおり `{entity}.{列}` / `{entity}.{event}` で持つ(`pending` だけは state 名)。
 */

import type { IntegrationDecl, OutboundIntegrationDecl } from './types.js';

/**
 * 呼び方の軸の値域。省略は `outbox`(従来どおり outbox のジョブ経由)。
 *
 * `user_sync` の行だけが `idempotency_source: reconcile`(冪等キーを受けない外部に予約の行の id を物の目印として載せ、事前は予約の行の一意が止め、
 * 事後は掃除が一覧を引いて突き合わせる。`local_ledger` の台帳ではない)を選べる。
 */
export const EXTERNAL_INVOCATIONS = ['outbox', 'user_sync'] as const;

/** 外部の状態を変える呼び出しの呼び方。 */
export type ExternalInvocation = (typeof EXTERNAL_INVOCATIONS)[number];

/** 予約の宣言(`reservation`)。外部を呼ぶ前に取る行の、entity・遷移・列・期限の対応。 */
export interface UserSyncReservation {
  readonly entity: string;
  readonly ownerField: string;
  readonly pending: string;
  readonly confirm: string;
  readonly fail: string;
  readonly expire: string;
  readonly recover: string;
  readonly reconcileField: string;
  readonly checkedField: string;
  readonly releasedField: string;
  readonly inflightField: string;
  readonly expiresField: string;
  /** 確定が書く結果の列(1 つ以上)。 */
  readonly resultFields: readonly string[];
  readonly reconcileAfterMs: number;
  readonly expiresAfterMs: number;
  readonly requestBudgetMs: number;
}

/** 掃除の宣言(`cleanup`)。 */
export interface UserSyncCleanup {
  readonly reconcileJob: string;
  readonly expireJob: string;
  readonly intervalMs: number;
}

/** 外部が守る約束(`contract`)。`keyTtlMs` は `external_key` だけ・`listVisibilityMs` は `reconcile` だけが持つ。 */
export type UserSyncContract = {
  readonly receiveMs: number;
  readonly settleMs: number;
  readonly keyTtlMs?: number;
  readonly listVisibilityMs?: number;
};

/** `user_sync` の行だけが持つ欄をひとまとめにしたもの。 */
export interface UserSyncAxes {
  readonly reconcilePort: string;
  readonly reservation: UserSyncReservation;
  readonly cleanup: UserSyncCleanup;
  readonly contract: UserSyncContract;
}

/** 送信の連携の `invocation`(`effect: write` の行だけが持ち、省略は `outbox`)と、`user_sync` の行だけが持つ軸。型は {@link isUserSync} で絞る。 */
export interface OutboundUserSyncFields extends Partial<UserSyncAxes> {
  readonly invocation?: ExternalInvocation;
}

/** `invocation: user_sync` の行(予約・掃除・約束・確かめの口が揃っている形)。 */
export type UserSyncIntegrationDecl = OutboundIntegrationDecl & UserSyncAxes & { readonly invocation: 'user_sync' };

/** 同期の外部書き込み(`invocation: user_sync`)の行か。 */
export function isUserSync(integration: IntegrationDecl): integration is UserSyncIntegrationDecl {
  return integration.direction === 'outbound' && integration.invocation === 'user_sync' && integration.reservation !== undefined;
}
