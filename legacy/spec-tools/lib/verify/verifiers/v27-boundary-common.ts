/**
 * V27 の共通部(置き場の型・Finding の作り方・両辺の言い方・右辺の範囲)。
 */

import type { DomainEnv } from '../../guard/ast.js';
import type { SourceLocation, SpecModel } from '../../model/types.js';
import type { BoundaryRow } from '../../model/types-boundary.js';
import type { Finding } from '../../kernel/finding.js';
import { pathInfo, type Interval } from './v27-boundary-geometry.js';
import type { OrderedComparison } from './v27-boundary-expr.js';

/** 行を持てる式の置き場 1 件。 */
export interface Target {
  /** メッセージの主語(例: `loan.report_overdue の guard`)。 */
  readonly subject: string;
  readonly aggregate: string;
  readonly source: string | undefined;
  readonly rows: readonly BoundaryRow[];
  readonly location: SourceLocation;
  readonly env: DomainEnv;
}

/** 下位の検査の名前(反例の `check`)。 */
export type Check = 'missing' | 'extra' | 'incomplete' | 'ambiguous' | 'mismatch' | 'unreachable' | 'undecided' | 'unsupported' | 'range' | 'immovable';

/** Finding を作る(すべて error)。 */
export function finding(check: Check, target: Target, location: SourceLocation, message: string, suggestion: string, pair: string): Finding {
  return {
    verifier: 'V27',
    severity: 'error',
    message: `${target.subject}: ${message}`,
    location,
    suggestion,
    counterexample: { check, pair },
  };
}

/** 比較の両辺の言い方(両辺の綴りだけ。演算子は言わない)。 */
export function pairText(left: string, right: string): string {
  return `${left} と ${right} の比較`;
}

/** 右辺の範囲(リテラルはその値 1 つ・欄はその範囲・`now` と引けないものは無限)。 */
export function fixedRange(model: SpecModel, target: Target, comparison: OrderedComparison): Interval {
  if (comparison.node.rhs.kind === 'number') return { min: comparison.node.rhs.value, max: comparison.node.rhs.value };
  if (comparison.node.rhs.kind === 'symbol') return { min: null, max: null };
  return pathInfo(model, target.aggregate, comparison.node.rhs.path)?.range ?? { min: null, max: null };
}

