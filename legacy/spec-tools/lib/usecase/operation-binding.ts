/**
 * 手書きの操作(`runner: manual`)が**どの RPC を呼ぶと宣言されているか**(判定だけを比べる計画の接地先)。
 *
 * 手書きの操作は専用の RPC を自分で呼びうる(T6 の入力の到達が手書きの遷移を見ないのと同じ事実)ので、
 * **命名規約で見つかる遷移 RPC を、その操作が呼ぶ RPC と読まない**。操作と RPC を結ぶ宣言は、いまはジョブカタログの
 * `realized_by`(同一トランザクションで実現される効果が、そのイベントで実現する RPC を名指す)だけである。
 * 宣言が無い・宣言が使えない操作は比べず、理由を言う(推測で RPC を引かない)。
 *
 * 比べられるのは、名指された RPC が操作の集約の表に宣言された `shape: transition`(生成物の本文でも手書きの本文でも、標準の遷移の引数を持つ)で、
 * 操作が遷移のときだけである。遷移の RPC は自分の状態機械を宣言しないので、同じ表の別の状態機械の遷移の RPC を名指していても見分けられない(known-gaps 48)。複合 RPC を呼ぶ操作の判定の突合の形は、まだ無い。
 *
 * 純関数であり throw しない。**アプリの語彙は 1 語も持たない。**
 */

import type { DataFunctionDecl } from '../model/data/types.js';
import { groundOperation } from '../semantics/operation-ground.js';
import { entityNameOfAggregate } from '../semantics/domain-index.js';
import { tableOf } from '../semantics/query-window-columns.js';
import { EQ_BINDING_WORDS } from '../messages/messages-eq.js';
import type { OperationBuildInput } from './operation-plan.js';
import type { OperationProblem } from './operation-plan-types.js';
import { effectsOf } from './step-plan-rpc.js';

/** 操作が呼ぶ RPC の宣言の読み。`bound` のときだけ、その RPC で判定の計画を組める。 */
export type OperationBinding =
  | { readonly kind: 'bound'; readonly fn: DataFunctionDecl }
  /** どの宣言も、この操作が呼ぶ RPC を名指していない。 */
  | { readonly kind: 'unbound' }
  /** ジョブカタログが読めず、効果を持つイベントの名指しの有無を確かめられない。 */
  | { readonly kind: 'undetermined' }
  /** ジョブカタログの一部の行が読めていない(読めた名指しが 1 つでも、読めない行が別の RPC を名指していないとは言えない)。 */
  | { readonly kind: 'incomplete' }
  /** 同じイベントについて、別々の RPC が名指されている(どれが呼ばれるか決められない)。 */
  | { readonly kind: 'several'; readonly rpcs: readonly string[] }
  /** 名指された RPC が data_table の `kind: rpc` に無い(T19 が error にする。ここでは比べない)。 */
  | { readonly kind: 'missing'; readonly rpc: string }
  /** 名指された RPC は、操作の集約の表ではない別の表に宣言されている(名前が規約に合っても、別の集約の RPC は呼ばれない)。 */
  | { readonly kind: 'other_table'; readonly rpc: string }
  /** 名指された RPC は遷移の定型の形ではない(複合 RPC など)。 */
  | { readonly kind: 'not_transition_rpc'; readonly fn: DataFunctionDecl }
  /** 名指された RPC は遷移の RPC だが、操作が遷移ではない(作成・編集・削除)。 */
  | { readonly kind: 'not_transition_operation'; readonly fn: DataFunctionDecl };

/** 読むのに要る入力(組み立ての入力のうち、ドメイン・data_table・ジョブカタログと阻害の印)。 */
export type BindingInput = Pick<OperationBuildInput, 'domain' | 'dataTables' | 'jobs' | 'jobsBlocked'>;

/**
 * 手書きの操作の呼ぶ RPC を、宣言(ジョブカタログの `realized_by`)から決める。
 *
 * @param op 操作 ID
 * @param input ドメイン仕様・data_table・ジョブカタログ
 * @returns 宣言の読み
 */
export function bindingOf(op: string, input: BindingInput): OperationBinding {
  // 読めない行があるカタログからは、名指しを数えない(数える前に決める。1 つの名指しだけが残る形が `bound` に行かない)。
  if ((input.jobs?.catalog?.unreadRows ?? 0) > 0) return { kind: 'incomplete' };
  const grounding = groundOperation(input.domain, op);
  const names = [...new Set((input.jobs?.catalog?.jobs ?? []).flatMap((job) => job.realizedBy?.[op] ?? []))].sort();
  if (names.length === 0) {
    const blocked = input.jobsBlocked === true && grounding.kind === 'transition' && effectsOf(grounding.entry.machine, grounding.entry.event).length > 0;
    return blocked ? { kind: 'undetermined' } : { kind: 'unbound' };
  }
  const [first, ...rest] = names;
  if (first === undefined || rest.length > 0) return { kind: 'several', rpcs: names };
  const isNamed = (candidate: DataFunctionDecl): boolean => candidate.kind === 'rpc' && candidate.name === first;
  const tables = input.dataTables?.tables ?? [];
  const declared = tables.flatMap((table) => table.functions).find(isNamed);
  if (declared === undefined) return { kind: 'missing', rpc: first };
  // 呼ばれるのは操作の集約の表の RPC だけである(`groundStep` が引くのと同じ表)。別の表の遷移の RPC は、名前が合っても読まない。
  const own = grounding.kind === 'unknown' ? undefined : tableOf(input.domain, entityNameOfAggregate(input.domain, grounding.entry.aggregate));
  const fn = tables.find((table) => table.table === own)?.functions.find(isNamed);
  if (fn === undefined) return { kind: 'other_table', rpc: first };
  if (fn.shape !== 'transition') return { kind: 'not_transition_rpc', fn };
  return grounding.kind === 'transition' ? { kind: 'bound', fn } : { kind: 'not_transition_operation', fn };
}

/** 比べない理由の文面(宣言の読みが `bound` でないとき)。 */
function reasonOf(binding: Exclude<OperationBinding, { kind: 'bound' }>): string {
  switch (binding.kind) {
    case 'unbound':
      return EQ_BINDING_WORDS.unbound;
    case 'undetermined':
      return EQ_BINDING_WORDS.undetermined;
    case 'incomplete':
      return EQ_BINDING_WORDS.incomplete;
    case 'several':
      return EQ_BINDING_WORDS.several(binding.rpcs);
    case 'missing':
      return EQ_BINDING_WORDS.missing(binding.rpc);
    case 'other_table':
      return EQ_BINDING_WORDS.otherTable(binding.rpc);
    case 'not_transition_rpc':
      return binding.fn.shape === 'composite'
        ? EQ_BINDING_WORDS.composite(binding.fn.name)
        : EQ_BINDING_WORDS.otherShape(binding.fn.name, binding.fn.shape ?? '宣言なし');
    case 'not_transition_operation':
      return EQ_BINDING_WORDS.notTransition(binding.fn.name);
  }
}

/**
 * 宣言の読みが `bound` でないときの、比べない理由(判定だけを比べる側に入れず、除外の一覧に載せる行)。
 *
 * @param op 操作 ID
 * @param binding 宣言の読み
 * @returns 除外の一覧の行(`bound` なら null)
 */
export function bindingProblem(op: string, binding: OperationBinding): OperationProblem | null {
  if (binding.kind === 'bound') return null;
  return {
    op,
    stage: 'binding',
    problem: {
      message: reasonOf(binding),
      suggestion:
        '手書きの操作の判定は、ジョブカタログの realized_by が結ぶ遷移の RPC(shape: transition)でだけ比べる。' +
        '結べない操作は手書きの差分テストで判定を比べる(命名規約で見つかる RPC を、その操作が呼ぶ RPC と読まない)',
      counterexample: { operation: op, binding: binding.kind },
    },
  };
}
