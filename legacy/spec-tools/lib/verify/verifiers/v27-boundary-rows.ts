/**
 * V27 境界の行(ADR-0020)。
 *
 * 順序のある比較(`<` `<=` `>` `>=`)に、書いた人の意図を `boundaries` の行として別に書かせ、
 * 式と突き合わせる。行は両辺(`left` / `right`)で引き、演算子は持たない。`before` / `at` / `after` は
 * `left` を `right` の 1 つ手前 / ちょうど / 1 つ先に置いたときの**式全体の結果**で、人が書く。
 *
 * 8 つの下位の検査(Finding の `counterexample.check` で見分ける。どれも error): 不足 / 余り / 不完全 / 曖昧 / 不一致 / 届かない点 /
 * 範囲の取り違え / 動かない比較。**文面は演算子も式の字面も評価した値も引用しない** —— 変異の目録の
 * `verify` 検出器は文面を指紋にするので、引用すると式を変えるだけで「捕った」に数えられる。
 *
 * 結果は評価器から借りず、比較の向きと `not` の数だけで決める(`v27-boundary-geometry.ts`)。
 * 判定器を使うのは「届かない点」だけで、ほかの原子があるときに、その比較を決め手にする割り当てが値域の中の点の
 * すべてで揃うかを問う(`v27-boundary-reach.ts`。配線は `lib/verify/z3-satisfiability.ts`)。`actor.{欄}` は
 * `session: true` の欄の宣言から種類と範囲を引く。
 */

import type { GuardExpr } from '../../guard/ast.js';
import type { SourceLocation, SpecModel } from '../../model/types.js';
import { BOUNDARY_POINTS, type BoundaryPoint, type BoundaryRow } from '../../model/types-boundary.js';
import type { Finding } from '../../kernel/finding.js';
import type { Verifier, VerifyContext } from '../../check-api/contract.js';
import { buildAggregateEnv } from '../../semantics/domain-env.js';
import {
  comparisonAt,
  isOrdered,
  outOfRangePoints,
  pathInfo,
  POINT_STEPS,
  stepSize,
  type OperandInfo,
} from './v27-boundary-geometry.js';
import { finding, pairText, fixedRange, type Target } from './v27-boundary-common.js';
import { reachabilityFindings } from './v27-boundary-reach.js';
import {
  canonical,
  orderedComparisons,
  type OrderedComparison,
} from './v27-boundary-expr.js';

/** モデルから行の置き場(遷移の `guard`・規則の `when`。行か式のどちらかがあるもの)を集める。 */
function collectTargets(model: SpecModel): readonly Target[] {
  const targets: Target[] = [];
  for (const [aggregate, specs] of model.aggregates) {
    const env = buildAggregateEnv(model, aggregate);
    const add = (subject: string, source: string | undefined, rows: readonly BoundaryRow[] | undefined, location: SourceLocation): void => {
      if (source === undefined && (rows ?? []).length === 0) return;
      targets.push({ subject, aggregate, source, rows: rows ?? [], location, env });
    };
    for (const machine of specs.stateMachines) {
      for (const event of machine.events) add(`${machine.machine}.${event.id} の guard`, event.guard, event.boundaries, event.location);
    }
    const access = specs.access;
    for (const rule of access?.creates ?? []) add(`${aggregate} の creates(by: ${rule.by})の when`, rule.when, rule.boundaries, rule.location);
    for (const rule of access?.writes ?? []) add(`${aggregate} の writes(by: ${rule.by})の when`, rule.when, rule.boundaries, rule.location);
    for (const rule of access?.deletes ?? []) add(`${aggregate} の deletes(by: ${rule.by})の when`, rule.when, rule.boundaries, rule.location);
    for (const rule of access?.reads ?? []) add(`${aggregate} の reads(by: ${rule.by})の when`, rule.when, rule.boundaries, rule.location);
  }
  return targets;
}

/** 行の宣言した点の結果。 */
function declared(row: BoundaryRow, point: BoundaryPoint): BoundaryRow['before'] {
  return row[point];
}

/** 行の置き場違い・欠けの一覧(不完全)。 */
function incompleteItems(row: BoundaryRow, kind: OperandInfo['kind']): readonly string[] {
  const items: string[] = [];
  const missing = BOUNDARY_POINTS.filter((point) => declared(row, point) === undefined);
  if (missing.length > 0) items.push(`${missing.join(' / ')} が無い`);
  if (row.note === undefined || row.note.trim() === '') items.push('note が無い');
  if (!isOrdered(kind)) items.push('この種類の値は順序で比べられない(行を書けない)');
  else if (kind === 'decimal' && (row.step === undefined || row.step <= 0)) items.push('decimal の欄には 0 より大きい step が要る');
  else if (kind !== 'decimal' && row.step !== undefined) items.push('step は decimal の欄にだけ書ける');
  return items;
}

/** 点の宣言と式の突き合わせ(不一致・範囲の取り違え)。 */
function pointFindings(
  target: Target,
  row: BoundaryRow,
  comparison: OrderedComparison,
  outside: ReadonlySet<BoundaryPoint>,
): readonly Finding[] {
  const pair = pairText(row.left, row.right);
  const out: Finding[] = [];
  for (const point of BOUNDARY_POINTS) {
    const value = declared(row, point);
    if (value === undefined) continue;
    const isOut = outside.has(point);
    if (isOut && value !== 'out_of_range') {
      out.push(finding('range', target, row.location, `${pair}の ${point} は値域の外にあるので out_of_range と書きます(結果は書けません)`, `${point} を out_of_range にする。値域の外の点は生成テストが飛ばします`, pair));
    } else if (!isOut && value === 'out_of_range') {
      out.push(finding('range', target, row.location, `${pair}の ${point} は値域の中にあるので out_of_range とは書けません`, `${point} に、その点での式全体の結果(true / false)を書く`, pair));
    } else if (!isOut && value !== (comparisonAt(comparison.node.op, POINT_STEPS[point]) !== comparison.negated)) {
      out.push(finding('mismatch', target, row.location, `${pair}の ${point} の結果が式と合いません`, `${point} に意図した結果を書き直す。意図のとおりなら式の比べ方(境界を含むか・向き)のほうを直す`, pair));
    }
  }
  return out;
}

/** 比較 1 つと行 1 つの突き合わせ。 */
function checkPair(
  model: SpecModel,
  ctx: VerifyContext,
  target: Target,
  expr: GuardExpr,
  comparison: OrderedComparison,
  row: BoundaryRow,
): readonly Finding[] {
  const pair = pairText(row.left, row.right);
  const info = pathInfo(model, target.aggregate, comparison.node.path);
  if (info === null) return [];
  const items = incompleteItems(row, info.kind);
  const findings: Finding[] = [];
  if (items.length > 0) findings.push(finding('incomplete', target, row.location, `${pair}の行が不完全です(${items.join(' / ')})`, '行に before / at / after / note をそろえる(decimal の欄は step も)', pair));
  // 両辺が同じパスの比較は、動く側と固定の側が離れず before / after の点が作れない(ADR-0020 D4-8)。どの行も通さない。
  if (isOrdered(info.kind) && canonical(comparison.left) === canonical(comparison.right)) {
    return [...findings, finding('immovable', target, row.location, `${pair}は両辺が同じパスで、before / after の点が作れず向きが行で固定されません`, '式からその比較を除く(両辺が同じパスの比較は、どちらにも動かせない)', pair)];
  }
  const size = stepSize(info.kind, row.step);
  if (!isOrdered(info.kind) || size === null) return findings;

  const outside = outOfRangePoints(info.range, fixedRange(model, target, comparison), size);
  if (BOUNDARY_POINTS.length - outside.size < 2) {
    return [...findings, finding('immovable', target, row.location, `${pair}は値域の中の点が 1 つ以下で、向きが行で固定されません`, '式からその比較を除く(刻み・範囲を見直して、値域の中の点を 2 つ以上にする)', pair)];
  }
  findings.push(...pointFindings(target, row, comparison, outside));
  const inside = BOUNDARY_POINTS.filter((point) => !outside.has(point));
  findings.push(...reachabilityFindings(model, ctx, target, expr, row, comparison, info, size, inside));
  return findings;
}

/** 置き場 1 件を見る。 */
function checkTarget(model: SpecModel, ctx: VerifyContext, target: Target): readonly Finding[] {
  let comparisons: readonly OrderedComparison[] = [];
  let expr: GuardExpr | undefined;
  if (target.source !== undefined) {
    const parsed = ctx.guards.parse(target.source);
    if (!parsed.ok) return [];
    expr = parsed.expr;
    comparisons = orderedComparisons(expr);
  }
  const key = (left: string, right: string): string => `${canonical(left)}\u0000${canonical(right)}`;
  const keys = [...new Set([...comparisons.map((c) => key(c.left, c.right)), ...target.rows.map((r) => key(r.left, r.right))])];
  const findings: Finding[] = [];
  for (const k of keys) {
    const cmps = comparisons.filter((c) => key(c.left, c.right) === k);
    const rows = target.rows.filter((r) => key(r.left, r.right) === k);
    const [first] = cmps;
    const [row] = rows;
    const pair = pairText(first?.left ?? row?.left ?? '', first?.right ?? row?.right ?? '');
    if (cmps.length > 1) {
      findings.push(finding('ambiguous', target, target.location, `${pair}が式に複数あり、どの比較の行か決まりません`, '式の比較を 1 つにする', pair));
    } else if (rows.length > 1) {
      findings.push(finding('ambiguous', target, rows[1]?.location ?? target.location, `${pair}の行が複数あります`, '行を 1 本にする(書いた結果が同じでも断ります)', pair));
    } else if (first === undefined && row !== undefined) {
      findings.push(finding('extra', target, row.location, `boundaries の行(${row.left} と ${row.right})に対応する順序のある比較が式にありません`, 'その行を消すか、両辺を式に書いた向きのままの綴りに直す', pair));
    } else if (first !== undefined && row === undefined) {
      const info = pathInfo(model, target.aggregate, first.node.path);
      if (info !== null && isOrdered(info.kind)) findings.push(finding('missing', target, target.location, `${pair}に境界の行がありません`, 'boundaries に left / right / before / at / after / note の行を足す', pair));
    } else if (first !== undefined && row !== undefined && expr !== undefined) {
      findings.push(...checkPair(model, ctx, target, expr, first, row));
    }
  }
  return findings;
}

/** V27 境界の行。 */
export const boundaryRowsVerifier: Verifier = {
  id: 'V27',
  title: '順序のある比較(guard・when)の境界の意図を boundaries の行で別に書かせ、式と突き合わせる(ADR-0020)',
  verify(model: SpecModel, ctx: VerifyContext): Finding[] {
    return collectTargets(model).flatMap((target) => checkTarget(model, ctx, target));
  },
};
