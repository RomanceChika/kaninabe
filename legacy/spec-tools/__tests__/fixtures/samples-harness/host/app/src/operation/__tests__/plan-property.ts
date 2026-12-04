/**
 * 生成ユニットテストの**性質**（fast-check）——「計画の判定 = エンジンの判定」。
 *
 * 仕様: docs/rules/decisions/common/ADR-0012-db-as-authority.md ③（一致の証明は生成する）
 *       docs/rules/process/backend/system/standards/conventions/testing/unit.md
 *
 * 場面ごとのテスト（`plan-harness.ts` を使う生成テスト）は「仕様が要求する意味クラスが
 * 実際に起きること」を確かめる。こちらが確かめるのは**その間のすべて**である —— ガード式の
 * 変数とロールの根拠になる列をランダムに振り、実行計画を通した結末が、同じ行から組み立てた
 * エンジンへの直接の照会と**必ず一致する**こと。
 *
 * 一致しない振り方が 1 つでもあれば、それは実行計画の配線（どの行を読むか・どの値をどの変数に
 * 載せるか・どの列がどのロールの根拠か）のどこかが宣言と食い違っているということである。
 * fast-check は反例を**縮小**して出すので、落ちたときに出るのは「どの列をどの値にしたら
 * ずれたか」の最小の 1 組になる。
 *
 * ここが持つのは軸（振る・実行する・突き合わせる）だけで、**何を振るかは計画と生成テストが
 * 渡す** —— 集約の名前も列の名前も 1 つも持たない。
 */

import fc from 'fast-check';
import { expect } from 'vitest';
import type { GuardEnv, GuardValue } from '@kaninabe/runtime/engine';
import { canCreate, canDelete, canFire, canWrite } from '@kaninabe/runtime/engine';
import type { RunFactSource, RunPlan, RunStepPlan } from '@kaninabe/runtime/plan';
import { GLOBAL_ROLES } from '@/domain/generated/roles';
import type { SessionProfile } from '@/domain/generated/session-profile';
import { runPlanOperation } from '@kaninabe/runtime/template';
import { planHarness } from './plan-harness';

/** 行 1 つぶんの「振る値の候補」。 */
export interface PropertyRow {
  readonly table: string;
  readonly id: string;
  /** 列 → その列が取りうる値（仕様から導いた候補）。 */
  readonly values: Readonly<Record<string, readonly (string | number | boolean | null)[]>>;
}

/** 性質の確認に要るもの。 */
export interface PropertyOptions {
  readonly plan: RunPlan;
  readonly rows: readonly PropertyRow[];
  readonly actorId: string;
  readonly actorClaims: SessionProfile | null;
  readonly input: Readonly<Record<string, unknown>>;
  readonly now: string;
}

/** 1 回の試行で振られた値（`表.列` → 値）。 */
type Draw = Readonly<Record<string, string | number | boolean | null>>;

/**
 * ランダムな行の値に対して「計画の判定 = エンジンの判定」を確かめる。
 *
 * @param options 計画・振る値の候補・実行者・入力・現在時刻
 */
export async function assertPlanMatchesEngine(options: PropertyOptions): Promise<void> {
  // 確かめるのは**判定**（許可・拒否）であり、RPC に渡る計算値ではない。計画が名指しした純関数は
  // 形だけ配線する（配線漏れは実行器が組み立て時に拒むので、空の表では走らない）。
  const run = runPlanOperation(options.plan, {}, stubComputes(options.plan));
  const arbitrary = fc.record(
    Object.fromEntries(
      options.rows.flatMap((row) =>
        Object.entries(row.values).map(([field, candidates]) => [
          `${row.table}.${field}`,
          fc.constantFrom(...candidates),
        ]),
      ),
    ),
  );
  await fc.assert(
    fc.asyncProperty(arbitrary as fc.Arbitrary<Draw>, async (draw) => {
      const rows = options.rows.map((row) => ({
        table: row.table,
        id: row.id,
        values: Object.fromEntries(
          Object.keys(row.values).map((field) => [field, draw[`${row.table}.${field}`] ?? null]),
        ),
      }));
      const { deps } = planHarness({ rows, outcome: { kind: 'saved', receipt: { returned: { shape: 'rows', rows: [{}] }, requestedEffects: [], outbox: 'unknown' } }, now: options.now });
      const result = await run(deps, {
        actorId: options.actorId,
        actorClaims: options.actorClaims,
        // 多要素認証の要求は判定の手前の直交する関門で、実行器のユニットテストが固定する。ここは判定だけを比べるので、
        // 要求する製品でも掛からないよう済ませたセッションで実行する(要求しない製品では実行器が読まない)。
        actorMfa: true,
        input: options.input,
      });
      expect(result.ok).toBe(expected(options, draw));
    }),
    { numRuns: 64 },
  );
}

/**
 * 計画が名指しした計算値の純関数を、`null` を返す形だけの関数で埋めた表。
 *
 * @param plan 計画
 * @returns 純関数名 → 空の関数
 */
function stubComputes(plan: RunPlan): Readonly<Record<string, () => null>> {
  if (plan.call.kind !== 'named') return {};
  const refs = plan.call.params.flatMap((param) => (param.source.kind === 'computed' ? [param.source.ref] : []));
  return Object.fromEntries(refs.map((ref) => [ref, () => null]));
}

/** 同じ行からエンジンへ直接問い合わせた結果（独立のオラクル）。 */
function expected(options: PropertyOptions, draw: Draw): boolean {
  const step = options.plan.steps[0];
  if (step === undefined) return false;
  const facts = factsOf(options, draw);
  const env = envOf(step, facts, options);
  const roles = rolesOf(step, facts, options);
  switch (step.kind) {
    case 'transition': {
      if (step.machine === null || step.event === null) return true;
      const state = step.stateFrom === null ? '' : String(valueOf(step.stateFrom, facts, options) ?? '');
      return canFire(step.machine, { state, actorRoles: roles, env }, step.event).allowed;
    }
    case 'create':
      return step.createRules === null || canCreate(step.createRules, { actorRoles: roles, env }).allowed;
    case 'delete':
      return step.deleteRules === null || canDelete(step.deleteRules, { actorRoles: roles, env }).allowed;
    default:
      return changedFields(step, options).every(
        (field) =>
          step.writeRules === null || canWrite(step.writeRules, { field, actorRoles: roles, env }).allowed,
      );
  }
}

/** 読んだ事実（`{集約}.{列}`）。計画の `reads` が言う表と列だけを写す。 */
function factsOf(options: PropertyOptions, draw: Draw): Readonly<Record<string, GuardValue>> {
  const facts: Record<string, GuardValue> = {};
  for (const read of options.plan.reads) {
    for (const field of read.fields) facts[`${read.entity}.${field}`] = draw[`${read.table}.${field}`] ?? null;
  }
  return facts;
}

/** 供給元 1 つを値にする。 */
function valueOf(
  source: RunFactSource,
  facts: Readonly<Record<string, GuardValue>>,
  options: PropertyOptions,
): GuardValue {
  switch (source.kind) {
    case 'external':
      return facts[source.ref] ?? null;
    case 'predicted':
      return source.value;
    case 'actor':
      return options.actorId;
    case 'now':
      return options.now;
    // 実行者のセッションの欄(テナント境界の `actor.{欄}`)。以前はこの枝が無く、下の入力の枝に落ちて入力の同名の欄を読んでいた
    // (セッションの欄で絞る宣言を持たない題材では誰も踏まず、題材 stores の生成テストを実行して初めて性質が赤になった。fix27 A2)。
    case 'session':
      return scalar((options.actorClaims as Readonly<Record<string, unknown>> | null)?.[source.field]);
    case 'input':
      return scalar(options.input[source.field]);
    default:
      // 供給元の種類を足したらここで型が止まる(黙って別の枝に落とさない)。
      return unknownSource(source);
  }
}

/** 値をガード式の値にする(文字列・数・真偽値のほかは null)。 */
function scalar(value: unknown): GuardValue {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? value : null;
}

/** 知らない供給元(型の網羅の止め)。 */
function unknownSource(source: never): never {
  throw new Error(`性質の確認が知らない供給元です: ${JSON.stringify(source)}`);
}

/** ガード式の変数の割当。 */
function envOf(
  step: RunStepPlan,
  facts: Readonly<Record<string, GuardValue>>,
  options: PropertyOptions,
): GuardEnv {
  const env: Record<string, GuardValue> = {};
  for (const fact of step.guardFacts) env[fact.variable] = valueOf(fact.source, facts, options);
  return env;
}

/** 成立するロール（グローバル + binding + claim）。 */
function rolesOf(
  step: RunStepPlan,
  facts: Readonly<Record<string, GuardValue>>,
  options: PropertyOptions,
): readonly string[] {
  // 性質の確認はログイン済みの実行者だけを振る（未ログインは文脈ロールが 1 つも立たない
  // 退化した場合であり、場面のテストが個別に実行している）。ロール ID は生成物から引く。
  // **既定のログインロールはプロフィールがあるときだけ立つ** —— 根拠は「認証済みであること」
  // ではなく「実行者の集約に行があること」であり、その写しがセッションのプロフィールである
  // （`_template/actor.ts` の `globalRole`）。
  const roles: string[] =
    options.actorClaims === null ? [GLOBAL_ROLES.anonymous] : [GLOBAL_ROLES.authenticated];
  for (const fact of step.roleFacts) {
    if (valueOf(fact.source, facts, options) === options.actorId) roles.push(fact.role);
  }
  for (const claim of step.claimFacts) {
    const profile = options.actorClaims;
    if (profile !== null && (profile as Readonly<Record<string, unknown>>)[claim.field] === true) roles.push(claim.role);
  }
  return roles;
}

/** その編集で実際に変わる欄（送られた鍵だけ）。 */
function changedFields(step: RunStepPlan, options: PropertyOptions): readonly string[] {
  return step.inputKeys.filter((key) => key !== 'id' && options.input[key] !== undefined);
}

