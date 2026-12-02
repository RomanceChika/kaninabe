/**
 * 単発の操作の組み立ての**結果の型**(`operation-plan.ts` が組み立て、`world/` と生成器が読む)。
 *
 * 型だけを置く(組み立ての入力 `OperationBuildInput` は `operation-plan.ts` に残す)。`operation-plan.ts` が同じ名前で再輸出するので、
 * 読み手の import は変わらない。
 *
 * ファイル I/O はしない純関数の置き場(scripts-code-quality.md)。**アプリの語彙は 1 語も持たない。**
 */

import type { PlanProblem, SavePlan } from './step-plan.js';
import type { ResolvedParam } from './param-source.js';
import type { SaveFacts } from './plan-facts.js';

/** 組み立て済みの単発の操作 1 つ。 */
export interface BuiltOperation {
  /** 操作 ID(`{machine}.{event}` または予約 ID)。 */
  readonly op: string;
  readonly plan: SavePlan;
  /** 解決済み引数(手順は 1 つなので 1 要素)。 */
  readonly params: readonly ResolvedParam[];
  readonly facts: SaveFacts;
  /**
   * 組み立てはできたが、**計画だけでは足りない**と機械が言える理由(不変条件 ID)。
   *
   * 1 種類しかない —— 自集約の外を参照する application 執行の不変条件
   * (`crossAggregateHooks`)。空なら「この計画で走りきれる」ということであり、それでも
   * `runner: manual` が宣言されていれば A15 が逆向きに指摘する。
   *
   * もう 1 つの印は `hasExtraErrors`(実行器が返せない失敗を契約として宣言している)である。
   */
  readonly incomplete: readonly string[];
}

/** 組み立てられなかった操作 1 件(= `runner: manual` の候補)。 */
export interface OperationProblem {
  readonly op: string;
  /** どの段で止まったか。 */
  readonly stage: 'ground' | 'params' | 'facts' | 'effects' | 'binding';
  readonly problem: PlanProblem;
}

/** `runner: manual` を宣言した操作 1 件と、その宣言が本当に要るか。 */
export interface ManualOperation {
  readonly op: string;
  readonly reason: string;
  /**
   * **宣言が無くても計画が導出できたか**(束 ⑰-3)。
   *
   * true なら「手書きを残す口」として `runner` が使われている ——`runner: manual` は
   * 「定型では書けない」ことの宣言であって、書けるものを手書きに留める `permit` ではない
   * (action-spec-writing.md §runner)。A15 がこの向きを error にするので、宣言だけが
   * 増えて実質の免除リストになる道が塞がっている。
   */
  readonly derivable: boolean;
}

/**
 * ジョブカタログが阻害のために、**判定を出さなかった**操作 1 件。
 *
 * 副作用(`effects`)を持つ操作は、その副作用が「書き込みと同一トランザクションで実現される種別」のジョブかどうかで
 * 定型 RPC で組めるかが変わる。カタログを渡せないとき、これは**判定できない**。欠けたカタログを空として判定すると、
 * 「導出できる」「manual は要らない」といった結論が、見ていない事実から出てしまう。
 */
export interface UndecidedOperation {
  readonly op: string;
  /** `runner: manual` を宣言した操作か(その場合は逆向きの「manual が要らない」判定を出さない)。 */
  readonly manual: boolean;
  /** 判定の材料になるはずだった副作用(ジョブ ID)。 */
  readonly effects: readonly string[];
}

/** 組み立ての結果。 */
export interface OperationBuildResult {
  readonly operations: readonly BuiltOperation[];
  readonly problems: readonly OperationProblem[];
  /**
   * `runner: manual` を宣言した操作(理由と、導出の可否)。
   * 判定を出さなかった操作(`undecided`)は `derivable: false` で載るが、それは「導出できない」の意味ではない。
   */
  readonly manual: readonly ManualOperation[];
  /** ジョブカタログが阻害のため、副作用に依る判定を出さなかった操作(阻害でなければ常に空)。 */
  readonly undecided: readonly UndecidedOperation[];
  /**
   * `runner: manual` の操作のうち、**判定まで**(接地・引数・事実の 3 段)組めたもの(操作 ID 順)。
   *
   * 副作用の段は通さない —— 手書きになった理由はそこにあり、一致の証明(`world/eq-catalog.ts`)は効果を渡さず判定だけを
   * engine と突き合わせるからである。導出できるか(`derivable`)も、計画だけで足りるか(`incomplete`)も問わない。
   * 実行計画(`operations`)には**入らない**: 実行コードの生成は `operations` だけを読むので、手書きの操作が
   * 汎用の実行器に載る道は無い。
   */
  readonly decisionOnly: readonly BuiltOperation[];
  /** `runner: manual` の操作のうち、判定まで組めなかったもの(1 操作につき最初に止まった段の問題 1 件。操作 ID 順)。 */
  readonly decisionExcluded: readonly OperationProblem[];
}
