/** アダプタの `issue` / `find` の戻りの型に要る `kind` の約束(X1 / X6 が共有する。読み取りは adapter-methods.ts)。 */

import type { AdapterMethod } from './adapter-methods.js';

/** `issue` の戻りに要る 2 つの失敗の種類(外部が作らなかったと確かに返した / それ以外すべて)。 */
export const ISSUE_FAILURE_KINDS = ['rejected', 'unknown'] as const;

/** `find` の戻りに要る 3 つの値。 */
export const FIND_KINDS = ['found', 'absent', 'indeterminate'] as const;

/** 予約の行の id を運ぶ識別子(アダプタが冪等キーまたは目印として外部に渡す)。 */
export const RESERVATION_ID_SYMBOL = 'reservationId';

/** 戻りの型注釈に足りない `kind` の並び。 */
export function missingKinds(method: AdapterMethod, required: readonly string[]): readonly string[] {
  return required.filter((kind) => !method.kinds.has(kind));
}
