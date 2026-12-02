/**
 * V27 の幾何(ADR-0020 D3)。**式を評価しない** —— 3 つの点・刻み・値域の外・届く点の有無を、
 * 両辺の種類と宣言された範囲だけから決める。結果(真偽)は比較の向きと `not` の数だけで決まり、
 * 評価器の出力を借りない。
 *
 * 動く側は常に `left`。点は `right - step` / `right` / `right + step` を `left` に当てる
 * (`before` = -1・`at` = 0・`after` = +1 の刻み数)。
 */

import type { CompareOp, PathRef } from '../../guard/ast.js';
import type { FieldDef, SpecModel } from '../../model/types.js';
import type { BoundaryPoint } from '../../model/types-boundary.js';
import { BOUNDARY_POINTS } from '../../model/types-boundary.js';
import { resolveEntityPath } from '../../model/path-resolve.js';

/** 両辺の値の種類(順序で比べられるものだけが `ordered`)。 */
export type OperandKind = 'integer' | 'decimal' | 'date' | 'datetime' | 'now' | 'other';

/** 範囲(`null` は宣言が無い側 = 無限)。 */
export interface Interval {
  readonly min: number | null;
  readonly max: number | null;
}

/** 片側の値の種類と宣言された範囲。 */
export interface OperandInfo {
  readonly kind: OperandKind;
  readonly range: Interval;
}

/** 範囲を持たない(宣言が無い)値。 */
const UNBOUNDED: Interval = { min: null, max: null };

/** 点の名前 → 刻みの数。 */
export const POINT_STEPS: Readonly<Record<BoundaryPoint, number>> = { before: -1, at: 0, after: 1 };

/** 欄の型を値の種類へ。 */
function kindOfField(field: FieldDef): OperandKind {
  switch (field.type.kind) {
    case 'integer':
    case 'decimal':
    case 'date':
    case 'datetime':
      return field.type.kind;
    default:
      return 'other';
  }
}

/** エンティティ名から欄を引く。 */
function findField(model: SpecModel, entity: string, field: string): FieldDef | undefined {
  for (const specs of model.aggregates.values()) {
    if (specs.entity?.entity === entity) return specs.entity.fields.find((candidate) => candidate.name === field);
  }
  return undefined;
}

/**
 * 左辺のパスの種類と範囲を引く。引けない(未定義・解決不能)ときは `null`(V2 が報告する)。
 *
 * @param model 仕様全体
 * @param aggregate 式が属する集約(パスの起点)
 * @param path 左辺のパス
 */
export function pathInfo(model: SpecModel, aggregate: string, path: PathRef): OperandInfo | null {
  if (path.segments.length === 1 && path.segments[0] === 'now') return { kind: 'now', range: UNBOUNDED };
  if (path.segments[0] === 'actor') return actorInfo(model, path);
  const origin = model.aggregates.get(aggregate)?.entity?.entity ?? aggregate;
  const resolved = resolveEntityPath(model, origin, path, 'subject');
  if (resolved.kind !== 'field') return null;
  const field = findField(model, resolved.entity, resolved.field);
  if (field === undefined) return null;
  return { kind: kindOfField(field), range: { min: field.min ?? null, max: field.max ?? null } };
}

/**
 * `actor.{欄}` の種類と範囲。実行者の属性は `session: true` の欄(V13 が 1 集約に閉じる。`resolveActorPath` が書ける欄を閉じている)
 * そのものなので、その欄の宣言を引く。`actor.id` は同一性で順序では比べない(`other`)。引けなければ `null`(V2 が報告する)。
 */
function actorInfo(model: SpecModel, path: PathRef): OperandInfo | null {
  if (resolveEntityPath(model, '', path, 'actor').kind !== 'reserved') return null;
  const name = path.segments[1];
  if (name === 'id') return { kind: 'other', range: UNBOUNDED };
  for (const specs of model.aggregates.values()) {
    const field = specs.entity?.fields.find((candidate) => candidate.session && candidate.name === name);
    if (field !== undefined) return { kind: kindOfField(field), range: { min: field.min ?? null, max: field.max ?? null } };
  }
  return null;
}

/** 動く側の種類が順序で比べられるか。 */
export function isOrdered(kind: OperandKind): boolean {
  return kind !== 'other';
}

/** 比較演算子が順序のあるものか。 */
export function isOrderedOp(op: CompareOp): boolean {
  return op === '<' || op === '<=' || op === '>' || op === '>=';
}

/** 刻み 1 つぶんの大きさ(decimal は行の `step`)。他は 1(日時はミリ秒・日は日で、範囲の宣言が無いので大きさは効かない)。 */
export function stepSize(kind: OperandKind, rowStep: number | undefined): number | null {
  if (kind === 'decimal') return rowStep !== undefined && rowStep > 0 ? rowStep : null;
  return 1;
}

/** 点 `k`(刻み数)での比較そのものの真偽。 */
export function comparisonAt(op: CompareOp, steps: number): boolean {
  switch (op) {
    case '<':
      return steps < 0;
    case '<=':
      return steps <= 0;
    case '>':
      return steps > 0;
    case '>=':
      return steps >= 0;
    default:
      return false;
  }
}

/** 区間を `shift` だけずらす。 */
function shifted(range: Interval, shift: number): Interval {
  return {
    min: range.min === null ? null : range.min + shift,
    max: range.max === null ? null : range.max + shift,
  };
}

/** 2 つの区間が交わるか(`null` は無限)。 */
function intersects(a: Interval, b: Interval): boolean {
  const low = a.min === null ? b.min : b.min === null ? a.min : Math.max(a.min, b.min);
  const high = a.max === null ? b.max : b.max === null ? a.max : Math.min(a.max, b.max);
  return low === null || high === null || low <= high;
}

/**
 * 値域の外にある点(固定の側の区間をその点のぶんだけずらすと、動く側の区間と交わらない)。
 *
 * @param moving 動く側の範囲
 * @param fixed 固定の側の範囲(リテラルならその値 1 つ)
 * @param size 刻みの大きさ
 */
export function outOfRangePoints(moving: Interval, fixed: Interval, size: number): ReadonlySet<BoundaryPoint> {
  return new Set(BOUNDARY_POINTS.filter((point) => !intersects(moving, shifted(fixed, POINT_STEPS[point] * size))));
}

/**
 * 値域の中の点のすべてに共通の、固定の側の値があるか(範囲だけの判定。他の原子は見ない)。
 * 値は刻みの格子の上にあるものとして、区間の中に格子の点が 1 つ以上あるかで決める。
 *
 * @param moving 動く側の範囲
 * @param fixed 固定の側の範囲
 * @param size 刻みの大きさ
 * @param points 値域の中の点
 */
export function hasCommonFixedValue(
  moving: Interval,
  fixed: Interval,
  size: number,
  points: readonly BoundaryPoint[],
): boolean {
  let low = fixed.min;
  let high = fixed.max;
  for (const point of points) {
    const offset = POINT_STEPS[point] * size;
    if (moving.min !== null) low = low === null ? moving.min - offset : Math.max(low, moving.min - offset);
    if (moving.max !== null) high = high === null ? moving.max - offset : Math.min(high, moving.max - offset);
  }
  if (low === null || high === null) return true;
  return Math.ceil(low / size - 1e-9) * size <= high + 1e-9;
}
