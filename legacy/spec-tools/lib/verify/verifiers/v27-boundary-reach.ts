/**
 * V27 の「届かない点」(ADR-0020 D4-6)。値域の中の点のすべてに共通の、その比較を決め手にする 1 組の割り当てがあるか。
 *
 * 範囲だけで決まる部分は TS で見る。ほかの原子があるときは判定器に問う: 両辺を参照しない式は充足性の問いとして、
 * 両辺を参照する式(`now >= a and now < b` など)は点ごとに動く側を `right + k * 刻み` に置いた問い(`ShiftQuery`)として。
 * 判定器を通していないとき・時間内に答えないときは、「届かない」とは言わず決められなかったことを別の文面で止める。
 */

import type { GuardExpr, ShiftQuery } from '../../guard/ast.js';
import type { SpecModel } from '../../model/types.js';
import type { BoundaryPoint, BoundaryRow } from '../../model/types-boundary.js';
import type { Finding } from '../../kernel/finding.js';
import type { VerifyContext } from '../../check-api/contract.js';
import { fixedRange, finding, pairText, type Target } from './v27-boundary-common.js';
import { decidingExpr, isBare, othersTouchOperands, othersUnsupported, type OrderedComparison } from './v27-boundary-expr.js';
import { hasCommonFixedValue, pathInfo, POINT_STEPS, type Interval, type OperandInfo } from './v27-boundary-geometry.js';

/** 式に現れるパスのうち、範囲を宣言しているもの。 */
function declaredRanges(model: SpecModel, ctx: VerifyContext, target: Target, expr: GuardExpr): Map<string, Interval> {
  const ranges = new Map<string, Interval>();
  for (const path of ctx.guards.collectPaths(expr)) {
    const range = pathInfo(model, target.aggregate, path)?.range;
    if (range !== undefined && (range.min !== null || range.max !== null)) ranges.set(path.segments.join('.'), range);
  }
  return ranges;
}

/** 式に、宣言された範囲(下限・上限)を表す比較を and で足す。 */
function withRanges(expr: GuardExpr, ranges: ReadonlyMap<string, Interval>): GuardExpr {
  let question = expr;
  for (const [name, range] of ranges) {
    const path = { segments: name.split('.') };
    if (range.min !== null) question = { kind: 'and', left: question, right: { kind: 'compare', path, op: '>=', rhs: { kind: 'number', value: range.min } } };
    if (range.max !== null) question = { kind: 'and', left: question, right: { kind: 'compare', path, op: '<=', rhs: { kind: 'number', value: range.max } } };
  }
  return question;
}

/** 点を動かす問い(固定の側がリテラルなら数・パスならそのパス)。 */
function shiftQuery(
  model: SpecModel,
  ctx: VerifyContext,
  target: Target,
  expr: GuardExpr,
  comparison: OrderedComparison,
  size: number,
  inside: readonly BoundaryPoint[],
): ShiftQuery | null {
  const rhs = comparison.node.rhs;
  if (rhs.kind === 'symbol') return null;
  return {
    expr,
    target: comparison.node,
    left: comparison.left,
    right: rhs.kind === 'number' ? { kind: 'number', value: rhs.value } : { kind: 'path', path: rhs.path.segments.join('.') },
    size,
    offsets: inside.map((point) => POINT_STEPS[point]),
    ranges: declaredRanges(model, ctx, target, expr),
    env: target.env,
  };
}

/** 判定器の答えを Finding に。届く(充足可能)なら空。 */
function verdictFindings(verdict: 'satisfiable' | 'unsatisfiable' | 'tautology' | 'unknown', target: Target, row: BoundaryRow, pair: string): readonly Finding[] {
  if (verdict === 'unsatisfiable') {
    return [finding('unreachable', target, row.location, `${pair}を決め手にする割り当てが、値域の中の点のすべてで揃いません(ほかの条件が結果を決めてしまうか、点のどれかで成り立ちません)`, '式を変えて、この比較が 3 つの点のすべてで結果を左右する割り当てが存在するようにする', pair)];
  }
  if (verdict === 'unknown') {
    return [finding('undecided', target, row.location, `${pair}を決め手にする割り当てがあるかを判定できませんでした`, '式を簡単にする(判定器が時間内に答えていない、または判定器を通していない)', pair)];
  }
  return [];
}

/**
 * 点に届く割り当てがあるか(範囲 → ほかの原子 → 判定器)。
 *
 * @param inside 値域の中の点
 */
export function reachabilityFindings(
  model: SpecModel,
  ctx: VerifyContext,
  target: Target,
  expr: GuardExpr,
  row: BoundaryRow,
  comparison: OrderedComparison,
  info: OperandInfo,
  size: number,
  inside: readonly BoundaryPoint[],
): readonly Finding[] {
  const pair = pairText(row.left, row.right);
  if (!hasCommonFixedValue(info.range, fixedRange(model, target, comparison), size, inside)) {
    return [finding('unreachable', target, row.location, `${pair}の値域の中の点に共通の割り当てがありません`, '式(範囲・他の条件)を変えて、3 つの点が同じ割り当てで届くようにする(刻み 1 つぶんの幅しかない範囲は等号で書く、など)', pair)];
  }
  if (isBare(expr, comparison.node)) return [];
  const operands = [comparison.left, comparison.right];
  if (!othersTouchOperands(expr, comparison.node, operands)) {
    // 範囲の表明は、ほかの原子が両辺を参照するかどうかに関わらず、式が読むすべての変数に付ける(D4-6)。
    const question = withRanges(decidingExpr(expr, comparison.node), declaredRanges(model, ctx, target, expr));
    return verdictFindings(ctx.guards.satisfiability(question, target.env).verdict, target, row, pair);
  }
  const query = othersUnsupported(expr, comparison.node, operands) ? null : shiftQuery(model, ctx, target, expr, comparison, size, inside);
  if (query === null) {
    return [finding('unsupported', target, row.location, `${pair}の両辺を、式のほかの原子(contains・文字列の右辺)が参照しており、点に届くかを V27 は決められません`, '両辺を参照する contains を式から分けるか、比較を単純にする(この形だけが V27 の決められない形)', pair)];
  }
  return verdictFindings(ctx.guards.shiftedSatisfiability?.(query)?.verdict ?? 'unknown', target, row, pair);
}
