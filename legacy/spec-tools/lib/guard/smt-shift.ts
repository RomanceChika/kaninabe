/**
 * 境界の点を動かす問いを SMT-LIB のスクリプトにする(V27。ADR-0020 D4-6)。
 *
 * 式は点ごとに 1 回写す(`translateToSmt` の付け替えで `left` だけを点ごとの別の変数 `left@k` にし、ほかの変数と
 * 値の符号化表は点のあいだで共有する)。点 `k` の式は「決め手にする」式(`deciding.ts`)で、点を結ぶ等式
 * `left@k = right + k * size` と、宣言された範囲、固定の側が刻みの格子の上にあることを足す。**充足可能 = すべての点に共通の
 * 1 組の割り当てがある**。
 */

import type { ShiftQuery } from './ast.js';
import { decidingExpr } from './deciding.js';
import { translateToSmt } from './smt.js';
import { symbol } from './smt-names.js';

/** 数を SMT-LIB の項へ(負は `(- x)`・指数表記は使わない)。 */
function numeral(value: number): string {
  const text = Number.isInteger(value) ? String(Math.abs(value)) : Math.abs(value).toFixed(12).replace(/0+$/u, '');
  return value < 0 ? `(- ${text})` : text;
}

/** 組み立て中のスクリプト(宣言と表明を 1 回ずつだけ持つ)。 */
class Script {
  private readonly declared = new Set<string>();
  private readonly lines: string[] = [];
  private readonly asserted = new Set<string>();

  /** 変数 1 本を(まだ無ければ)宣言する。 */
  declare(name: string): void {
    if (this.declared.has(name)) return;
    this.declared.add(name);
    this.lines.push(`(declare-const ${name} Real)`);
  }

  /** 写像の出力(宣言と表明の行)を畳んで足す。 */
  absorb(block: string): void {
    for (const line of block.split('\n')) {
      const declared = /^\(declare-const (\|[^|]*\||\S+) /u.exec(line)?.[1];
      if (declared === undefined) this.assert(line.replace(/^\(assert (.*)\)$/u, '$1'));
      else if (!this.declared.has(declared)) {
        this.declared.add(declared);
        this.lines.push(line);
      }
    }
  }

  /** 表明を 1 本足す(同じ字面は 1 回だけ)。 */
  assert(term: string): void {
    if (term === '') return;
    const line = `(assert ${term})`;
    if (this.asserted.has(line)) return;
    this.asserted.add(line);
    this.lines.push(line);
  }

  text(): string {
    return this.lines.join('\n');
  }
}

/** 範囲の表明(宣言の無い側は無限)。 */
function rangeTerm(name: string, range: { readonly min: number | null; readonly max: number | null }): string {
  const parts = [
    ...(range.min === null ? [] : [`(>= ${name} ${numeral(range.min)})`]),
    ...(range.max === null ? [] : [`(<= ${name} ${numeral(range.max)})`]),
  ];
  return parts.length === 0 ? '' : parts.length === 1 ? (parts[0] ?? '') : `(and ${parts.join(' ')})`;
}

/**
 * 問いを SMT-LIB のスクリプトにする。同じ問いは同じ字面になる(答えの表の鍵)。
 *
 * @param query 境界の点を動かす問い
 * @returns `check-sat` の前までのスクリプト
 */
export function shiftScript(query: ShiftQuery): string {
  const script = new Script();
  const valueIndex = new Map<string, number>();
  const deciding = decidingExpr(query.expr, query.target);
  const fixedPath = query.right.kind === 'path' ? query.right.path : null;
  const rightName = fixedPath === null ? null : symbol(fixedPath);
  if (fixedPath !== null && rightName !== null) {
    script.declare(rightName);
    // 固定の側は刻みの格子の上にある(整数・ミリ秒・日は 1、decimal は step の倍数)。
    script.assert(query.size === 1 ? `(is_int ${rightName})` : `(is_int (/ ${rightName} ${numeral(query.size)}))`);
    const own = query.ranges.get(fixedPath);
    if (own !== undefined) script.assert(rangeTerm(rightName, own));
  }
  for (const k of query.offsets) {
    const moved = `${query.left}@${k}`;
    const movedName = symbol(moved);
    const translation = translateToSmt(deciding, query.env, {
      rename: (name) => (name === query.left ? moved : name),
      valueIndex,
    });
    script.declare(movedName);
    script.absorb(translation.declarations);
    const base = rightName ?? numeral(query.right.kind === 'number' ? query.right.value : 0);
    const shift = k === 0 ? base : `(+ ${base} ${numeral(k * query.size)})`;
    script.assert(`(= ${movedName} ${shift})`);
    const leftRange = query.ranges.get(query.left);
    if (leftRange !== undefined) script.assert(rangeTerm(movedName, leftRange));
    script.assert(translation.formula);
  }
  for (const [path, range] of query.ranges) {
    if (path === query.left || path === fixedPath) continue;
    script.assert(rangeTerm(symbol(path), range));
  }
  return script.text();
}
