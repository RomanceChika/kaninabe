/**
 * 「その比較を決め手にする割り当て」を問う式(V27。ADR-0020 D2)。
 *
 * 比較を定数に置き換えた 2 つの式 `E[真]` と `E[偽]` が食い違う割り当てで真になる式を作る。充足可能なら、その比較の
 * 真偽を入れ替えると式全体の真偽も入れ替わる割り当てがある。空の `in` は偽(その否定が真)として定数に使う。
 */

import type { CompareNode, GuardExpr, PathRef } from './ast.js';

/** 比較を定数に置き換える(空の `in` は偽。その否定が真)。 */
function constant(path: PathRef, value: boolean): GuardExpr {
  const falsity: GuardExpr = { kind: 'in', path, values: [] };
  return value ? { kind: 'not', operand: falsity } : falsity;
}

/** `target` を定数 `value` に置き換えた式。 */
function replaced(expr: GuardExpr, target: CompareNode, value: boolean): GuardExpr {
  switch (expr.kind) {
    case 'and':
    case 'or':
      return { kind: expr.kind, left: replaced(expr.left, target, value), right: replaced(expr.right, target, value) };
    case 'not':
      return { kind: 'not', operand: replaced(expr.operand, target, value) };
    default:
      return expr === target ? constant(target.path, value) : expr;
  }
}

/**
 * その比較を決め手にする割り当てがあるか、を問う式: `E[真]` と `E[偽]` が食い違う割り当てで真になる。
 * 充足可能なら、その比較の真偽を入れ替えると式全体の真偽も入れ替わる割り当てがある。
 *
 * @param expr 式全体
 * @param target 決め手にする比較
 */
export function decidingExpr(expr: GuardExpr, target: CompareNode): GuardExpr {
  const whenTrue = replaced(expr, target, true);
  const whenFalse = replaced(expr, target, false);
  return {
    kind: 'or',
    left: { kind: 'and', left: whenTrue, right: { kind: 'not', operand: whenFalse } },
    right: { kind: 'and', left: { kind: 'not', operand: whenTrue }, right: whenFalse },
  };
}
