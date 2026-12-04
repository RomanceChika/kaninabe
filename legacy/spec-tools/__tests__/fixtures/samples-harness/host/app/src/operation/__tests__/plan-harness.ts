/**
 * 生成ユニットテスト（`__tests__/generated/**`）が使う**依存の fake**。
 *
 * 仕様: docs/rules/decisions/common/ADR-0012-db-as-authority.md ③（一致の証明は生成する）
 *       docs/rules/process/backend/system/standards/conventions/testing/unit.md
 *
 * 実行器（`_template/run-plan.ts`）が外に要るのは 4 つだけである —— 行を読む口・定型 RPC を
 * 実行する口・複合 RPC を呼び出す口・時計。ここはその 4 つを、**場面が宣言した行と結末**で答えるだけの
 * ものに置き換える。集約の名前も列の名前も 1 つも持たない（表名も列名も計画が渡す）。
 *
 * 行は `表:id` で引く。**id まで見る**のが肝で、「入力が指す行ではなく実行者の行を読む」
 * 取り違え（束 ⑰-2 で実測した権限の穴）はここで初めて見える —— 違う行を読めば見つからず、
 * 判断材料が揃わないので拒否になる。
 *
 * `vi.mock()` によるモジュール差し替えはしない（注入点に渡すだけ。testing/unit.md）。
 */

import type { RunPlanDeps } from '@kaninabe/runtime/template';
import type { Clock, RpcCaller, UsecaseCallOutcome, UsecaseFactReader, UsecaseRepository } from '@kaninabe/runtime/ports';
import { runtimeBindings } from '@/domain/generated/runtime-bindings';

/** 場面が用意する行 1 つ。 */
export interface HarnessRow {
  readonly table: string;
  readonly id: string;
  readonly values: Readonly<Record<string, string | number | boolean | null>>;
}

/** 実行された RPC 1 回。 */
export interface HarnessCall {
  readonly rpc: string;
  readonly args: unknown;
}

/** 場面の宣言。 */
export interface HarnessOptions {
  readonly rows: readonly HarnessRow[];
  /** RPC の fake が返す結末。 */
  readonly outcome: UsecaseCallOutcome;
  /** 判断材料としての現在時刻（ISO 8601 の UTC 表記）。 */
  readonly now: string;
}

/** 組み立てた依存と、実行された RPC の記録。 */
export interface Harness {
  readonly deps: RunPlanDeps;
  readonly calls: readonly HarnessCall[];
}

/**
 * 場面の宣言から、実行器に渡す依存を組み立てる。
 *
 * @param options 用意する行・RPC の結末・現在時刻
 * @returns 実行器に渡す依存と、実行された RPC の記録（呼び出し後に読む）
 */
export function planHarness(options: HarnessOptions): Harness {
  const calls: HarnessCall[] = [];
  const facts: UsecaseFactReader = {
    readFields: (table, id, fields) => {
      const row = options.rows.find((candidate) => candidate.table === table && candidate.id === id);
      if (row === undefined) return Promise.resolve(null);
      // 実物（`fact.reader.ts`）と同じく、要求された列だけを返し、無い列は空にする。
      return Promise.resolve(
        Object.fromEntries(fields.map((field) => [field, row.values[field] ?? null])),
      );
    },
  };
  const record = (rpc: string, args: unknown): Promise<UsecaseCallOutcome> => {
    calls.push({ rpc, args });
    return Promise.resolve(options.outcome);
  };
  const rpc: RpcCaller = { call: (name, args) => record(name, args) };
  const usecases: UsecaseRepository = { call: (name, args) => record(name, args) };
  const clock: Clock = { now: () => new Date(options.now) };
  return { deps: { facts, usecases, rpc, clock, bindings: runtimeBindings }, calls };
}
