// Internal to the runtime: the one decision about a step. The executor and a screen ask here, so for the same facts they never disagree.
import { refusalKindOfReason, type GuardEnv, type GuardValue, type RefusalKind, type RunPlan, type RunStep, type Stage } from "@kaninabe/contract/plan";
import { rolesIn } from "../actor/identity.ts";
import type { ResolvedRoles } from "../actor/index.ts";
import { canFire, evaluateGuard, refusedRole, type Permit } from "../engine/index.ts";
import { columnOf } from "./built.ts";

type Row = Readonly<Record<string, GuardValue>>;

export interface StepFacts {
  readonly row: Readonly<Record<string, GuardValue>> | null;
  readonly expected: Readonly<Record<string, GuardValue>> | null;
  readonly now: string | null;
  readonly actorId: string | null;
}
export type StepDecision =
  | { readonly allowed: true; readonly permit: Permit; readonly nextState: string; readonly effects: readonly string[] }
  | { readonly allowed: false; readonly kind: RefusalKind; readonly stage: Stage; readonly reason: string; readonly roles: readonly string[] };
export type StepRefusal = Extract<StepDecision, { allowed: false }>;

/** A decision, and whether a fact that is missing could have changed it. */
interface Judged {
  readonly decision: StepDecision;
  readonly settled: boolean;
}

const EXPECTED = "expected_";
const own = (row: Row, column: string): GuardValue | undefined => (Object.hasOwn(row, column) ? row[column] : undefined);

/** Whoever may fire the event of this step from some state. A refusal names all of them, so that it tells nothing about the state of the target. */
export const rolesFor = ({ rules }: RunStep): readonly string[] =>
  rules.kind === "transition" ? [...new Set(rules.machine.transitions.flatMap(({ event, by }) => (event === rules.event ? by : [])))] : [];

const refusal = (step: RunStep, kind: RefusalKind, stage: Stage, reason: string): StepRefusal => ({ allowed: false, kind, stage, reason, roles: kind === "forbidden" ? rolesFor(step) : [] });

const transitionOf = ({ rules }: RunStep): Extract<RunStep["rules"], { kind: "transition" }> => {
  if (rules.kind !== "transition") throw new Error(`a ${rules.kind} step is not built yet`);
  return rules;
};

/** The refusal of someone who may never do this step. It needs no fact, so nothing is read for them. */
export function refusedByRole(step: RunStep, roles: ResolvedRoles): StepRefusal | null {
  const { machine, event } = transitionOf(step);
  const refused = refusedRole(machine, event, rolesIn(roles));
  return refused === null ? null : refusal(step, refusalKindOfReason(refused.reason), refused.stage, refused.reason);
}

/** The values that the conditions name. A fact that is missing has no entry, and a condition on it is then unknown. */
const envOf = (step: RunStep, { row, now, actorId }: StepFacts): GuardEnv =>
  Object.fromEntries(
    step.guardFacts.flatMap(({ variable, source }): (readonly [string, GuardValue])[] => {
      if (source.kind === "actor") return [[variable, actorId]];
      if (source.kind === "now") return now === null ? [] : [[variable, now]];
      const column = columnOf(step, source);
      const value = column === undefined || row === null ? undefined : own(row, column);
      return value === undefined ? [] : [[variable, value]];
    }),
  );

const lacks = (env: GuardEnv, paths: readonly string[] = []): boolean => paths.some((path) => !Object.hasOwn(env, path));

/** Whether a read rule lets the person see the target. A condition is about a target, so where there is none it does not hold, even one that asks only for the actor. */
const sightOf = ({ visibleTo }: RunStep, roles: readonly string[], row: Row | null, env: GuardEnv): "seen" | "hidden" | "open" => {
  const rules = visibleTo.filter(({ by }) => by.some((role) => roles.includes(role)));
  if (rules.some(({ when }) => when === null)) return "seen";
  if (rules.length === 0) return "hidden";
  if (row === null) return "open";
  const found = rules.flatMap(({ when }) => (when === null ? [] : [evaluateGuard(when, env)]));
  if (found.some(({ value }) => value === "true")) return "seen";
  return found.some((one) => one.value === "unknown" && lacks(env, one.unresolvedPaths)) ? "open" : "hidden";
};

const isStale = ({ expectedKeys }: Pick<RunPlan, "expectedKeys">, row: Row, expected: Row): boolean =>
  expectedKeys.some((key) => {
    const seen = own(expected, key);
    return seen === undefined || seen !== own(row, key.slice(EXPECTED.length));
  });

/** Role, premise, state and guard, in the order of `SHAPE_ORDER.transition`. The first refusal is the answer. */
export function judgeStep(plan: Pick<RunPlan, "expectedKeys">, step: RunStep, roles: ResolvedRoles, facts: StepFacts): Judged {
  const { machine, event, stateFrom } = transitionOf(step);
  const never = refusedByRole(step, roles);
  if (never !== null) return { decision: never, settled: true };
  const { row, expected } = facts;
  const env = envOf(step, facts);
  const sight = sightOf(step, rolesIn(roles), row, env);
  if (sight !== "seen") return { decision: refusal(step, "forbidden", "role", "role_forbidden"), settled: sight === "hidden" };
  if (row === null) return { decision: refusal(step, "conflict", "premise", "target_missing"), settled: false };
  if (expected !== null && isStale(plan, row, expected)) return { decision: refusal(step, "conflict", "premise", "stale"), settled: true };
  const state = own(row, columnOf(step, stateFrom) ?? "");
  if (typeof state !== "string") return { decision: refusal(step, "conflict", "state", "invalid_from"), settled: state !== undefined };
  const fired = canFire(machine, event, { state, actorRoles: rolesIn(roles), env });
  if (fired.allowed) return { decision: { allowed: true, permit: fired.permit, nextState: fired.transition.to, effects: fired.transition.effects }, settled: true };
  return { decision: refusal(step, refusalKindOfReason(fired.reason), fired.stage, fired.reason), settled: !lacks(env, fired.detail.unresolvedPaths) };
}

/** The decision alone. `expected: null` leaves the comparison with the seen values out. The facts are taken as checked. */
export function decideStep(plan: Pick<RunPlan, "expectedKeys">, step: RunStep, roles: ResolvedRoles, facts: StepFacts): StepDecision {
  return judgeStep(plan, step, roles, facts).decision;
}
