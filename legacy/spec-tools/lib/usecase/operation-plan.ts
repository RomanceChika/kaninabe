/**
 * **単発の操作**(action_spec 1 本)の実行計画を組み立てる入口(束 ⑰ 設計 §1-1)。
 *
 * ## 1 操作 = 手順が 1 つの保存点
 *
 * 保存点の実行器(`_template/run-plan.ts`)は「事実を読む → 手順ごとに `permit` → hooks →
 * RPC を 1 回 → 拒否の写像」を汎用に行う。**単発の操作はその手順が 1 つの場合にすぎない**
 * (設計 §0)。したがってここは新しい導出器を作らず、保存点の導出器に**手順 1 つの保存点**を
 * 食わせる薄い層である。導出が 1 つなら、保存点と単発の操作が食い違うことが原理的に起こらない。
 *
 * 単発で変わるのは 2 点だけで、どちらも `SavePlan.single` が運ぶ —— 状態を**予測しない**
 * (先行手順が無い)ことと、呼ぶのが複合 RPC ではなくその手順の定型 RPC であることである。
 *
 * このファイルの責務は**計画の組み立て**である。「計画だけでは足りない」印の読み取り
 * (`operation-plan-marks.ts`)は、組み立てを要らず印だけを使う生成器(`generate/render/` の 2 本)も
 * 直接読むので別の部品になっている。
 *
 * ファイル I/O はしない純関数(scripts-code-quality.md)。**アプリの語彙は 1 語も持たない。**
 */

import type { SourceLocation, SpecModel } from '../model/types.js';
import type { GuardServices } from '../guard/ast.js';
import type { ActionSpec, ActionSpecModel } from '../model/trace/types.js';
import type { DataFunctionDecl, DataTableSpecModel } from '../model/data/types.js';
import type { JobSpecModel } from '../model/job/types.js';
import type { UsecaseSaveDecl, UsecaseSpec } from '../model/usecase/types.js';
import { isInTransactionJob } from '../semantics/operation-catalogs.js';
import { resolveSaveParams } from './param-source.js';
import { planSave } from './step-plan.js';
import { bindingOf, bindingProblem } from './operation-binding.js';
import type { PlanProblem, SavePlan } from './step-plan.js';
import { resolveSaveFacts } from './plan-facts.js';
import type {
  BuiltOperation,
  ManualOperation,
  OperationBuildResult,
  OperationProblem,
  UndecidedOperation,
} from './operation-plan-types.js';
import { crossAggregateHooks, hasExtraErrors } from './operation-plan-marks.js';

export type { BuiltOperation, ManualOperation, OperationBuildResult, OperationProblem, UndecidedOperation } from './operation-plan-types.js';

/** 組み立てに要る入力。 */
export interface OperationBuildInput {
  readonly domain: SpecModel;
  readonly guards: GuardServices;
  readonly actions: ActionSpecModel | undefined;
  readonly dataTables: DataTableSpecModel | undefined;
  readonly jobs: JobSpecModel | undefined;
  /**
   * ジョブカタログを採っているのに渡せない(阻害)。true のとき、**副作用を持つ操作の判定は出さず** `undecided` に載せる
   * (`jobs` が undefined でも「ジョブが無い」とは読まない)。省略は false(カタログの有無を `jobs` どおりに読む)。
   */
  readonly jobsBlocked?: boolean;
}

/**
 * 全 action_spec から単発の操作の実行計画を組み立てる。
 *
 * @param input ドメイン仕様・ガード解析・action_spec・data_table・ジョブカタログ
 * @returns 組み立てられた計画と、組み立てられなかった理由と、宣言された例外
 */
export function buildOperationPlans(input: OperationBuildInput): OperationBuildResult {
  const actions = input.actions;
  if (actions === undefined || input.dataTables === undefined || !input.dataTables.available) {
    return { operations: [], problems: [], manual: [], undecided: [], decisionOnly: [], decisionExcluded: [] };
  }
  const operations: BuiltOperation[] = [];
  const problems: OperationProblem[] = [];
  const manual: ManualOperation[] = [];
  const undecided: UndecidedOperation[] = [];
  const decisionOnly: BuiltOperation[] = [];
  const decisionExcluded: OperationProblem[] = [];
  for (const action of [...actions.actions].sort((a, b) => a.handles.raw.localeCompare(b.handles.raw))) {
    const op = action.handles.raw;
    if (action.runner !== undefined) {
      // **宣言した操作も導出を試みる**(束 ⑰-3)。試さないと「面倒だから manual と書く」が
      // 黙って通り、宣言された例外が実質の免除リストになる。導出の費用は全操作ぶん既に
      // 払っているので、ここで 1 本増えても変わらない。落ちた理由は捨てる(それが宣言の理由)。
      const pending: string[] = [];
      const decision = decisionOf(action, input);
      const attempted = decision.ok ? realize(decision.built, input, [], pending) : null;
      // 判定だけを比べる計画は、**宣言が結ぶ RPC** で組む(`derivable` の試しは命名規約のままでよい)。
      const compared = decisionOnlyOf(action, input);
      if (compared.ok) decisionOnly.push(compared.built);
      else decisionExcluded.push(compared.problem);
      if (pending.length > 0) undecided.push({ op, manual: true, effects: pending });
      manual.push({
        op,
        reason: action.runner.reason,
        derivable: attempted !== null && attempted.incomplete.length === 0 && !hasExtraErrors(action),
      });
      continue;
    }
    const pending: string[] = [];
    const built = buildOne(action, input, problems, pending);
    if (pending.length > 0) undecided.push({ op, manual: false, effects: pending });
    if (built !== null) operations.push(built);
  }
  return { operations, problems, manual, undecided, decisionOnly, decisionExcluded };
}

/**
 * 1 操作ぶんの組み立て(判定まで → 副作用の実現機構)。
 *
 * ジョブカタログが阻害のとき、最後の段(副作用の実現機構)だけが判定できない。そこまで届いた操作が
 * 副作用を持つなら、その ID を `undecided` へ積み、計画も問題も返さない(null)。前の段の問題は
 * カタログに依らないので従来どおり返す。
 */
function buildOne(
  action: ActionSpec,
  input: OperationBuildInput,
  problems: OperationProblem[],
  undecided: string[],
): BuiltOperation | null {
  const decision = decisionOf(action, input);
  if (!decision.ok) {
    problems.push(...decision.all);
    return null;
  }
  return realize(decision.built, input, problems, undecided);
}

/** 判定まで組めた操作の副作用の実現機構の段(阻害・同一トランザクションの副作用)を通す。通らなければ null。 */
function realize(
  built: BuiltOperation,
  input: OperationBuildInput,
  problems: OperationProblem[],
  undecided: string[],
): BuiltOperation | null {
  if (input.jobsBlocked === true) {
    const effects = [...new Set(built.plan.steps.flatMap((step) => step.effects))];
    if (effects.length > 0) {
      undecided.push(...effects);
      return null;
    }
  }
  const unrealized = transactionEffects(built.plan, input.jobs);
  if (unrealized.length > 0) {
    problems.push({ op: built.op, stage: 'effects', problem: unrealizedEffects(built.op, built.plan.rpcName, unrealized) });
    return null;
  }
  return built;
}

/**
 * その操作の副作用のうち、**同一トランザクションで実現される**種別のもの。
 *
 * ジョブカタログの `kind` が「書き込みと同一トランザクションで実現済み」を意味する行は
 * キューに積まれない —— 実現するのは専用の RPC である。定型 RPC はそれを行わないので、この
 * 副作用を持つ操作の計画は**定型では組み立てられない**。
 */
function transactionEffects(plan: SavePlan, jobs: JobSpecModel | undefined): readonly string[] {
  const byId = new Map((jobs?.catalog?.jobs ?? []).map((job) => [job.id, job]));
  return plan.steps.flatMap((step) => step.effects.filter((id) => isInTransactionJob(byId.get(id))));
}

/** 定型 RPC では実現できない副作用を持つ。 */
function unrealizedEffects(op: string, rpcName: string, effects: readonly string[]): PlanProblem {
  return {
    message:
      `${op} の副作用 ${effects.join(' / ')} は同一トランザクションで実現される種別なので、` +
      `定型 RPC ${rpcName} では組み立てられません`,
    suggestion:
      'その副作用を実現する専用の RPC を呼ぶ操作なので、action_spec に ' +
      '"runner: { kind: manual, reason: ... }" を宣言して手書きのまま残す。あるいは副作用を' +
      'ジョブ(キューに積む形)に変えて、定型 RPC で書けるようにする',
    counterexample: { operation: op, function: rpcName, effects: effects.join(' / ') },
  };
}

/**
 * 組み立てられなかった理由を人が読む 1 本のテキストにする。
 *
 * @param problems 組み立てられなかった理由
 * @returns 反例つきのメッセージ
 */
export function operationProblemText(problems: readonly OperationProblem[]): string {
  const lines = problems.map(
    ({ op, stage, problem }) =>
      `  - [${op}/${stage}] ${problem.message}\n    対処: ${problem.suggestion}\n    反例: ` +
      Object.entries(problem.counterexample)
        .map(([key, value]) => `${key}=${value}`)
        .join(', '),
  );
  return `操作の実行計画を組み立てられません:\n${lines.join('\n')}`;
}

/** 判定までの組み立ての結果(組めたら計画、止まったら最初に止まった段の問題 1 件)。 */
export type DecisionResult =
  | { readonly ok: true; readonly built: BuiltOperation }
  | { readonly ok: false; readonly problem: OperationProblem; readonly all: readonly OperationProblem[] };

/**
 * 1 操作ぶんの判定までの組み立て(接地 → 引数 → 事実)。
 *
 * 副作用の実現機構はここでは見ない(`realize`)。**手書きの操作もこの段までは同じ導出器を通る**ので、実行計画で走る操作と
 * 手書きの操作の判定は同じ計画から出る(2 つの導出器が食い違うことが原理的に起こらない)。
 */
export function decisionOf(action: ActionSpec, input: OperationBuildInput, bound?: DataFunctionDecl): DecisionResult {
  const op = action.handles.raw;
  const { usecase, save } = syntheticSave(action);
  const planned = planSave(usecase, save, { domain: input.domain, actions: input.actions ?? null, dataTables: input.dataTables, ...(bound === undefined ? {} : { bound }) }, true);
  if (!planned.ok) return stopped(op, 'ground', planned.problems);
  const resolved = resolveSaveParams(planned.plan, input.domain);
  if (!resolved.ok) return stopped(op, 'params', resolved.problems);
  const facts = resolveSaveFacts({
    plan: planned.plan,
    params: resolved.steps,
    domain: input.domain,
    guards: input.guards,
  });
  if (!facts.ok) return stopped(op, 'facts', facts.problems);
  return {
    ok: true,
    built: {
      op,
      plan: planned.plan,
      params: resolved.steps[0] ?? [],
      facts: facts.facts,
      incomplete: crossAggregateHooks(planned.plan, facts.facts.invariantHooks, input.domain),
    },
  };
}

/**
 * 手書きの操作の**判定だけを比べる計画**(宣言が結ぶ RPC で組む)。
 *
 * 命名規約で見つかる RPC には**戻らない**: 手書きの操作は専用の RPC を自分で呼びうるので、宣言(ジョブカタログの `realized_by`)が
 * 遷移の RPC(`shape: transition`)に結んだ操作だけが、その RPC で接地・引数・事実の 3 段を通る。結べない操作は `binding` の段で止まり、理由を言う。
 */
export function decisionOnlyOf(action: ActionSpec, input: OperationBuildInput): DecisionResult {
  const binding = bindingOf(action.handles.raw, input);
  const problem = bindingProblem(action.handles.raw, binding);
  if (problem !== null || binding.kind !== 'bound') {
    const unnamed = stopped(action.handles.raw, 'binding', []);
    return unnamed.ok ? unnamed : { ok: false, problem: problem ?? unnamed.problem, all: [problem ?? unnamed.problem] };
  }
  return decisionOf(action, input, binding.fn);
}

/** 止まった段の問題を、結果の形にする(問題が空で止まることは無いが、空でも黙らせず名指す)。 */
function stopped(op: string, stage: OperationProblem['stage'], problems: readonly PlanProblem[]): DecisionResult {
  const all = problems.map((problem) => ({ op, stage, problem }));
  const unnamed: OperationProblem = {
    op,
    stage,
    problem: { message: `${op} の組み立てが ${stage} の段で止まりました`, suggestion: '止まった段の仕様を確かめる', counterexample: { operation: op } },
  };
  return { ok: false, problem: all[0] ?? unnamed, all };
}

/**
 * action_spec 1 本を「手順が 1 つの保存点」に写す。名前は反例の文面にだけ出る。
 * `migration` を空にするのは単発の操作が複合 RPC を持たない(= 生成 SQL が無い)ためである。
 */
function syntheticSave(action: ActionSpec): { readonly usecase: UsecaseSpec; readonly save: UsecaseSaveDecl } {
  const location: SourceLocation = action.location;
  const save: UsecaseSaveDecl = {
    id: action.handles.event,
    label: action.handles.raw,
    migration: '',
    steps: [
      {
        op: action.handles.raw,
        alias: null,
        label: null,
        repeat: false,
        defaultsSelf: false,
        location,
      },
    ],
    location,
  };
  return {
    usecase: {
      id: action.id,
      name: action.handles.machine,
      goal: action.handles.raw,
      actor: '',
      start: '',
      done: '',
      saves: [save],
      budget: {},
      accept: [],
      testCases: [],
      relPath: action.relPath,
      location,
    },
    save,
  };
}
