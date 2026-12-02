/**
 * V27 が式から読むもの(ADR-0020)。順序のある比較を `not` の数つきで集め、ほかの原子が両辺を
 * 参照しているかを見て、「その比較を決め手にする」式(`E[比較 := 真]` と `E[比較 := 偽]` が違う割り当て)を作る。
 */

import type { GuardExpr, PathRef } from '../../guard/ast.js';
import { isOrderedOp } from './v27-boundary-geometry.js';

export { decidingExpr } from '../../guard/deciding.js';

/** 比較の節。 */
export type { CompareNode } from '../../guard/ast.js';
import type { CompareNode } from '../../guard/ast.js';

/** 式の中の順序のある比較 1 つ(両辺は式に書いた綴り)。 */
export interface OrderedComparison {
  readonly node: CompareNode;
  /** その比較の上にある `not` の数が奇数か。 */
  readonly negated: boolean;
  readonly left: string;
  readonly right: string;
}

/** 数値の綴りを正規形へ(`0.0` と `0` を同じに)。パスなどはそのまま。 */
export function canonical(text: string): string {
  const trimmed = text.trim();
  return /^-?\d+(\.\d+)?$/u.test(trimmed) ? String(Number(trimmed)) : trimmed;
}

/** パスの綴り。 */
function spell(path: PathRef): string {
  return path.segments.join('.');
}

/** 比較の右辺の綴り。 */
function rhsSpelling(node: CompareNode): string {
  if (node.rhs.kind === 'path') return spell(node.rhs.path);
  return node.rhs.kind === 'number' ? canonical(String(node.rhs.value)) : node.rhs.value;
}

/**
 * 式の順序のある比較を出現順に集める。
 *
 * @param expr 式
 * @param negated 上にある `not` の数が奇数か(再帰の内部用)
 */
export function orderedComparisons(expr: GuardExpr, negated = false): readonly OrderedComparison[] {
  switch (expr.kind) {
    case 'and':
    case 'or':
      return [...orderedComparisons(expr.left, negated), ...orderedComparisons(expr.right, negated)];
    case 'not':
      return orderedComparisons(expr.operand, !negated);
    case 'compare':
      return isOrderedOp(expr.op)
        ? [{ node: expr, negated, left: spell(expr.path), right: rhsSpelling(expr) }]
        : [];
    default:
      return [];
  }
}

/** 原子 1 つが参照するパスの綴り。 */
function referencedPaths(expr: GuardExpr): readonly string[] {
  switch (expr.kind) {
    case 'compare':
      return expr.rhs.kind === 'path' ? [spell(expr.path), spell(expr.rhs.path)] : [spell(expr.path)];
    case 'in':
    case 'null':
      return [spell(expr.path)];
    case 'contains':
      return [spell(expr.path), spell(expr.ref)];
    default:
      return [];
  }
}

/** 式の原子(節)を出現順に。 */
function leaves(expr: GuardExpr): readonly GuardExpr[] {
  switch (expr.kind) {
    case 'and':
    case 'or':
      return [...leaves(expr.left), ...leaves(expr.right)];
    case 'not':
      return leaves(expr.operand);
    default:
      return [expr];
  }
}

/** ほかの原子が両辺のどちらかを参照しているか(点の割り当てが他の原子と絡む形)。 */
export function othersTouchOperands(expr: GuardExpr, target: CompareNode, operands: readonly string[]): boolean {
  return leaves(expr).some(
    (leaf) => leaf !== target && referencedPaths(leaf).some((path) => operands.includes(path)),
  );
}

/** ほかに原子が無い(式が比較 1 つ、またはその `not`)か。 */
export function isBare(expr: GuardExpr, target: CompareNode): boolean {
  return leaves(expr).every((leaf) => leaf === target);
}

/**
 * 点を動かす問いにできない形: 両辺を参照するほかの原子が `contains`・`is null`(自由な真偽値に逃がす原子で、点ごとの付け替えが写せない)。
 *
 * @param expr 式全体
 * @param target 決め手にする比較
 * @param operands 両辺の綴り
 */
export function othersUnsupported(expr: GuardExpr, target: CompareNode, operands: readonly string[]): boolean {
  return leaves(expr).some(
    (leaf) => leaf !== target && (leaf.kind === 'contains' || leaf.kind === 'null') && referencedPaths(leaf).some((path) => operands.includes(path)),
  );
}
