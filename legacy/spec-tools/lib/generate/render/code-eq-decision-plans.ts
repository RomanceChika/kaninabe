/**
 * 判定だけを比べる手書きの操作(`runner: manual`)の計画 → 設計図(`eq-worlds.ts`)の `eqDecisionPlans` の節。
 *
 * 手書きの操作は実行計画(`operation-plans.ts`)を持たず、その本体は人が書く。それでも判定を下す定型 RPC は計画で走る
 * 兄弟と同じなので、engine の判定を引く材料(規則の表・ガードの変数・ロールの根拠)を**計画と同じ書式で**ここに載せ、
 * 一致の証明のアダプタが `operationPlans` と合わせてハーネスに渡す。
 *
 * **実行コードには載らない** —— 計画がある限り実行器は走らせうるが、この計画は判定だけを引く用途で、効果の手順は
 * 組んでいない(`operation-plan.ts` の `decisionOf`)。だから設計図の側に置き、`operation-plans.ts`・Server Action・Composition Root・
 * 生成の単体テストには出さない。
 *
 * 規約どおりファイル I/O はしない純粋関数。
 */

import type { BuiltOperation } from '../../usecase/operation-plan.js';
import { docComment, tsString } from '../../gen-kit/code-emit.js';
import { planImports } from './usecase-plan-types.js';
import { renderPlan } from './code-operation-plans.js';

/** 節の中身(import の行と、定数の宣言の行)。 */
export interface DecisionPlansSection {
  /** 計画が引く規則表・状態機械の import(型の import を含む。ファイル先頭に置く)。 */
  readonly imports: readonly string[];
  /** `eqDecisionPlans` の宣言(コメントつき)。 */
  readonly lines: readonly string[];
}

/**
 * 判定だけを比べる操作の計画の節を組む。
 *
 * @param operations 判定だけを比べる操作(0 件でも空の定数を出す。アダプタが常に合わせて渡すため)
 * @returns import と宣言の行
 */
export function decisionPlansSection(operations: readonly BuiltOperation[]): DecisionPlansSection {
  const sorted = [...operations].sort((a, b) => a.op.localeCompare(b.op));
  const entries = sorted.map((operation) => `  ${tsString(operation.op)}: ${renderPlan(operation)},`);
  return {
    imports: planImports(
      sorted.flatMap((operation) => operation.plan.steps),
      ['RunPlan'],
    ),
    lines: [
      docComment([
        '判定だけを比べる手書きの操作(`runner: manual`)の計画(操作 ID → 計画)。',
        '',
        '一致の証明のアダプタが、実行計画(`operation-plans.ts`)と合わせてハーネスに渡す。**判定を引く材料だけ**であり、',
        '実行コード(Server Action・Composition Root・生成の単体テスト)には載らない。実行計画と鍵は重ならない。',
      ]),
      `export const eqDecisionPlans = {${entries.length === 0 ? '' : `\n${entries.join('\n')}\n`}} as const satisfies Readonly<Record<string, RunPlan>>;`,
    ],
  };
}
