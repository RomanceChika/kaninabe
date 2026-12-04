/**
 * **トリガ関数の受け入れの行の照らし**(隔離の門 `isolation-gate.ts` とトリガの advisory lock `trigger-advisory.ts` の閉じた受け入れの表が
 * 共有する。点検 D25s4-4 で 2 つの写しを 1 つにした。純関数)。
 *
 * 行は理由と、理由を示す試験の ID と、その試験が載る表・見る不変条件を名指す。照らすのは次の 4 つである。
 *
 * 1. 理由が空でない。
 * 2. 表が、その関数を**実際に付けた表**(実 DB の `pg_trigger.tgrelid`)の 1 つである(以前は照らさず、別の行の表・不変条件・試験の写し間違いが
 *    緑だった。点検の台本 round4/probe/run2.ts)。
 * 3. 不変条件が、その表の**集約の**不変条件である(生成物 `dataTableOwnInvariants`。表の entity を持つ集約の invariants)。
 * 4. 試験の ID が、表 → 不変条件の試験の登録簿(生成物 `dataTableInvariantTestCaseIds`)にある。
 */

import 'server-only';

/** 実 DB のトリガ関数 1 つ(名前・定義・その関数を付けた表)。 */
export interface TriggerFunction {
  readonly name: string;
  /** 関数の定義(`pg_get_functiondef`)。 */
  readonly body: string;
  /** その関数を付けたトリガの表(`pg_trigger.tgrelid`。スキーマ修飾なし)。 */
  readonly tables: readonly string[];
}

/** 受け入れの行が名指す根拠(理由・表・不変条件・試験の ID)。 */
export interface AcceptEvidence {
  readonly function: string;
  readonly reason: string;
  readonly table: string;
  readonly invariant: string;
  readonly test: string;
}

/** 照らしの材料(どれも生成物)。 */
export interface AcceptRegistries {
  /** 表 → 不変条件 → 試験の ID(`dataTableInvariantTestCaseIds`)。 */
  readonly tests: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
  /** 表 → その表の集約の不変条件(`dataTableOwnInvariants`)。 */
  readonly own: Readonly<Record<string, readonly string[]>>;
}

/**
 * 受け入れの行 1 つの根拠の食い違い。
 *
 * @param accept - 受け入れの行
 * @param fn - 名指したトリガ関数(実 DB に無ければ undefined。在不在は呼び手が別に名指す)
 * @param registries - 照らしの材料
 * @returns 食い違いの文面(無ければ空)
 */
export function acceptEvidenceProblems(accept: AcceptEvidence, fn: TriggerFunction | undefined, registries: AcceptRegistries): string[] {
  const problems: string[] = [];
  if (accept.reason.trim() === '') problems.push(`[理由の無い受け入れ] ${accept.function}`);
  if (fn !== undefined && !fn.tables.includes(accept.table)) {
    problems.push(`[表の違う受け入れ] ${accept.function} —— 受け入れの表「${accept.table}」は、関数を付けた表(${fn.tables.join('・') || '無し'})にありません`);
  }
  if (!(registries.own[accept.table] ?? []).includes(accept.invariant)) {
    problems.push(`[集約の違う不変条件] ${accept.function} —— 不変条件「${accept.invariant}」は ${accept.table} の集約の不変条件にありません`);
  }
  if (!(registries.tests[accept.table]?.[accept.invariant] ?? []).includes(accept.test)) {
    problems.push(`[試験の無い受け入れ] ${accept.function} —— 試験の ID「${accept.test}」が ${accept.table} の ${accept.invariant} の試験の登録簿にありません`);
  }
  return problems;
}
