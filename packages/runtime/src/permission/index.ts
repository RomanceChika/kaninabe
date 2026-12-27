// The entry `@kaninabe/runtime/permission` (interface book, section 22): whether a screen offers an operation. It gives no permission: the operation is judged again when it runs.
import type { GuardValue, PlanSet, RefusalKind, Stage } from "@kaninabe/contract/plan";
import { shapeOf } from "../actor/identity.ts";
import { rolesOf, type Actor } from "../actor/index.ts";
import { builtPlan } from "./built.ts";
import { shownFactsOf, timeOf } from "./facts.ts";
import { judgeStep, refusedByRole } from "./step.ts";

export { decideStep } from "./step.ts";
export type { StepDecision, StepFacts } from "./step.ts";

export type Affordance = { readonly operation: string; readonly fields: readonly string[] | null } & { readonly __affordance: never };
/** What a screen holds: the values that its read shows (`row: null` when it read no row), and no time unless it says so. */
export interface AffordanceFacts {
  readonly row: Readonly<Record<string, GuardValue>> | null;
  readonly now: string | null;
}
/** `settled` is false when a fact that is missing could have changed the refusal. */
export type AffordanceDecision =
  | { readonly allowed: true; readonly affordance: Affordance }
  | { readonly allowed: false; readonly kind: RefusalKind | "mfa"; readonly stage: Stage | null; readonly reason: string; readonly settled: boolean };

/** Decides as the executor does, without the comparison with a state that was seen before. A value in another form than its column has is a fault, as it is there. */
export function decideAffordance(set: PlanSet, operation: string, actor: Actor, facts: AffordanceFacts): AffordanceDecision {
  const { plan, step, read } = builtPlan(set, operation);
  const known = shapeOf(actor);
  const roles = rolesOf(set, actor);
  const never = refusedByRole(step, roles); // before the facts are looked at, as the executor does before it reads them
  if (never !== null) return { allowed: false, kind: never.kind, stage: never.stage, reason: never.reason, settled: true };
  const { row, now } = facts;
  const checked = { row: shownFactsOf(read, row), expected: null, now: now === null ? null : timeOf(now), actorId: known.kind === "human" ? known.id : null };
  const { decision, settled } = judgeStep(plan, step, roles, checked);
  if (!decision.allowed) return { allowed: false, kind: decision.kind, stage: decision.stage, reason: decision.reason, settled };
  return { allowed: true, affordance: Object.freeze(Object.assign(JSON.parse("{}"), { operation, fields: null })) };
}
