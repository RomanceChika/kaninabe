/**
 * 台帳のエントリの持ち主(製品か仕組みか)。
 *
 * 保証台帳は 2 本ある —— 製品のもの(`specs/backend/guarantees.md`)と、仕組みが自分自身について持つもの
 * (`framework/guarantees.md`)。テストケース ID の台帳は 1 本のまま両方を載せ(A9 が台帳をまたぐ重複を拾う)、
 * 仕組みの側のエントリにだけ `owner: 'framework'` を付ける。**付いていなければ製品**である。
 *
 * `TcRegistryEntry` の型そのものには欄を足さない(C24 の写し元の閉包に入る葉で、触ると RPC のモデルの hash が動く)。
 * 構造的に上位の型として足し、読む口はこのファイルの `ownerOf` 1 本にする。
 */

import type { LedgerOwner } from '../kernel/ledger-owner.js';
import type { ScopeOwner } from '../kernel/scope-owner.js';
import type { TcRegistryEntry } from './types.js';

export type { LedgerOwner };

/** 持ち主つきの台帳エントリ(仕組みの台帳の写し取りが作る)。 */
export interface OwnedTcRegistryEntry extends TcRegistryEntry {
  readonly owner: LedgerOwner;
}

/**
 * エントリの持ち主。
 *
 * @param entry 台帳のエントリ
 * @returns `owner` が仕組みなら 'framework'、それ以外(欄が無い)は 'product'
 */
export function ownerOf(entry: TcRegistryEntry): LedgerOwner {
  return 'owner' in entry && entry.owner === 'framework' ? 'framework' : 'product';
}

/** 台帳の `specId` が system 走査の event を指すときの接頭辞(A10 が `scans[].test_cases` を台帳のエントリに写すときに付ける)。 */
export const SCAN_SPEC_ID_PREFIX = 'scan:';

/**
 * テストケースの、実装の範囲(`implemented`)の持ち主。
 *
 * テストの突合(A6・Q6・S8・T3・Y9・H3・X4・Z1・A10)が「`@tc` がどこにも無い」不在の指摘に付ける印の持ち主と、生成器が
 * 生成テストに付ける印の持ち主は、**この 1 つの関数から出る**(同じ持ち主を別々の場所に書かない)。
 *
 * - 操作・読み取り・画面・表・use case: その仕様の id(`specId`)。`scan:` 始まりの `specId` は system 走査の event(A10)
 * - 認証フロー・外部連携・保証台帳: カタログ 1 枚(カタログ単位の持ち主。台帳の `specId` がそのままカタログの id で、各仕様のパーサーが
 *   id を固定の値にする。値の定数を読まないのは、この層が種類のモデルを読まない土台だから)。仕組み自身の台帳の行は持ち主を持たない
 * - 通知・ジョブ: 範囲の持ち主を出さない(いまは突合の印も付けない)
 *
 * 仕組みの見張りテストの置き場の下を指す製品の保証台帳の行は、置き場に依るので呼ぶ側(Z1)が `null` に上書きする。
 *
 * @param entry 台帳のエントリ
 * @returns 持ち主。範囲では外れない(持ち主を持たない)行は `null`
 */
export function tcOwnerOf(entry: TcRegistryEntry): ScopeOwner | null {
  switch (entry.specKind) {
    case 'action_spec':
      return entry.specId.startsWith(SCAN_SPEC_ID_PREFIX)
        ? { kind: 'scan', id: entry.specId.slice(SCAN_SPEC_ID_PREFIX.length) }
        : { kind: 'action', id: entry.specId };
    case 'query_spec':
      return { kind: 'query', id: entry.specId };
    case 'screen_spec':
      return { kind: 'screen', id: entry.specId };
    case 'data_table':
      return { kind: 'table', id: entry.specId };
    case 'usecase_spec':
      return { kind: 'usecase', id: entry.specId };
    case 'auth_spec':
    case 'external_spec':
      return { kind: 'catalog', id: entry.specId };
    case 'guarantee_spec':
      return ownerOf(entry) === 'framework' ? null : { kind: 'catalog', id: entry.specId };
    case 'notification_spec':
    case 'job_spec':
      return null;
  }
}
