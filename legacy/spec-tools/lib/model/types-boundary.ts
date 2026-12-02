/**
 * `boundaries`(順序のある比較の境界の行)の型。ADR-0020。
 *
 * 置き場は state_spec の `events[]`(`guard` の隣)と access_spec の `creates` / `writes` /
 * `deletes` / `reads`(`when` の隣)。行は**比較の両辺**(`left` / `right`)で引き、演算子は持たない。
 * 欠けている欄は**パーサーが落とさず**、V27 が「不完全」として名指す(1 か所で報告するため)。
 */

import type { SourceLocation } from './types-common.js';

/** 3 つの点での式全体の結果。値域の外にある点だけ `out_of_range`。 */
export type BoundaryOutcome = boolean | 'out_of_range';

/** 行の 3 つの点(動く側 `left` を、固定の側 `right` の 1 つ手前 / ちょうど / 1 つ先に置く)。 */
export const BOUNDARY_POINTS = ['before', 'at', 'after'] as const;

/** 点の名前。 */
export type BoundaryPoint = (typeof BOUNDARY_POINTS)[number];

/** `boundaries` の 1 行。 */
export interface BoundaryRow {
  /** 式に書いた向きの左辺(パスの綴り)。 */
  readonly left: string;
  /** 式に書いた向きの右辺(パスまたはリテラルの綴り)。 */
  readonly right: string;
  readonly before?: BoundaryOutcome;
  readonly at?: BoundaryOutcome;
  readonly after?: BoundaryOutcome;
  /** なぜそうか(必須。空でない自由文)。 */
  readonly note?: string;
  /** 刻み(decimal の欄にだけ必須)。 */
  readonly step?: number;
  readonly location: SourceLocation;
}
