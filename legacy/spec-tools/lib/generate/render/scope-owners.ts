/**
 * 生成器が実装の範囲の印(`gen-kit/scope-mark.ts`)に使う持ち主を、仕様から引く口。
 *
 * 持ち主の id は検査(`absentFor`)が使う id と同じで、操作は `action.id`、画面・表・use case はそれぞれの仕様の id である。
 * 生成器ごとに引き方を書き散らさないよう、複数の生成器が同じ持ち主を引くものはここに置く。
 */

import type { GeneratedSection } from '../../gen-kit/generator.js';
import { ownedBy } from '../../gen-kit/scope-mark.js';
import { preconditionFailure } from '../../kernel/generator-precondition.js';
import type { ScopeOwner } from '../../kernel/scope-owner.js';
import type { DataTableSpec, DataTableSpecModel } from '../../model/data/types.js';
import type { ActionSpec, ActionSpecModel } from '../../model/trace/types.js';
import { computeExampleSets, type ComputeExampleSet } from '../../semantics/compute-examples.js';

/** 操作(`{machine}.{event}`)の持ち主(その操作の action_spec の id)。仕様が無い・操作に当たる仕様が無いときは `undefined`。 */
export function actionOwnerOfOp(actions: ActionSpecModel | undefined, op: string): ScopeOwner | undefined {
  const action = (actions?.actions ?? []).find((candidate) => candidate.handles.raw === op);
  return action === undefined ? undefined : { kind: 'action', id: action.id };
}

/**
 * 操作の生成物のセクションに、その操作の action_spec の持ち主の印を付ける。
 *
 * 操作に当たる仕様が無いのは起こらないはずの場合で、印を付けずに出さず、生成器の前提の失敗(`preconditionFailure`)で止める
 * (付け忘れを黙って通さない。action_spec の読み込みが無いときも同じ)。
 *
 * @param actions action_spec のモデル
 * @param op 操作(`{machine}.{event}`)
 * @param section 操作の生成物のセクション
 * @returns 持ち主の印つきのセクション
 */
export function ownedByOp(actions: ActionSpecModel | undefined, op: string, section: GeneratedSection): GeneratedSection {
  const owner = actionOwnerOfOp(actions, op);
  if (owner === undefined) {
    return preconditionFailure('A2', [
      {
        message: `操作 ${op} の生成物に、持ち主にする action_spec が見つかりません(handles が ${op} の action_spec がありません)`,
        suggestion: `action_spec の handles に ${op} を宣言する(操作の生成物の持ち主は、その操作の action_spec)`,
        counterexample: { op },
        location: { file: section.file },
      },
    ]);
  }
  return ownedBy(owner, section);
}

/**
 * 集約(entity)名 → その集約のテーブル仕様(同じ集約を名乗る表が複数あれば、並びの後ろのもの)。
 *
 * 一致の証明の生成テスト(`code-equivalence-tests`)と、その行を書く data_table の `test_cases` の生成ブロック(`data-table-eq-tests`)は、
 * 同じ表をこの 1 本で引く(テストケースが載る仕様 = 持ち主の表)。
 */
export function tablesByEntity(dataTables: DataTableSpecModel | undefined): ReadonlyMap<string, DataTableSpec> {
  return new Map((dataTables?.tables ?? []).map((table) => [table.entity ?? '', table]));
}

/**
 * 画面の部品のセクションに、その画面の持ち主の印を付ける。
 *
 * 画面が仕様に見つからないのは起こらないはずの場合で、印を付けずに出さず、生成器の前提の失敗(`preconditionFailure`)で止める。
 *
 * @param screen 部品の画面の仕様
 * @param section 画面の部品のセクション
 * @returns 持ち主の印つきのセクション
 */
export function ownedByScreen(screen: { readonly id: string } | undefined, section: GeneratedSection): GeneratedSection {
  if (screen === undefined) {
    return preconditionFailure('S0', [
      {
        message: '画面の部品の生成物に、持ち主にする画面の仕様が見つかりません',
        suggestion: '画面の部品は画面の仕様(screen_spec)から出す。仕様の読み込みが落ちていないかを先に確かめる',
        counterexample: {},
        location: { file: section.file },
      },
    ]);
  }
  return ownedBy({ kind: 'screen', id: screen.id }, section);
}

/** 計算値の例の表を持つ action_spec と、その例の表(操作の並び → 宣言順。通し番号は操作の中で振られる)。 */
export interface ActionComputeExamples {
  readonly action: ActionSpec;
  readonly sets: readonly ComputeExampleSet[];
}

/**
 * 例の表を持つ action_spec ごとに、例の表をまとめる。
 *
 * 生成テスト(`code-compute-examples`)の持ち主と、その行を書く action_spec の `test_cases` の生成ブロック
 * (`action-compute-example-cases`)が、同じ action_spec の束ねを使う。
 *
 * @param actions action_spec の並び
 * @returns 例の表を持つ action_spec(並びは仕様の並び)
 */
export function computeExamplesByAction(actions: readonly ActionSpec[]): ActionComputeExamples[] {
  return actions.flatMap((action) => {
    const sets = computeExampleSets([action]);
    return sets.length === 0 ? [] : [{ action, sets }];
  });
}
