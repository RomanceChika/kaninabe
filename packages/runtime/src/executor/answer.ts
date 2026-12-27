// Internal to the runtime: what the caller hears of a refusal and of the answer of the database. One event has one answer, whichever of the two finds it.
import { SHAPE_ORDER, type PlanSet, type RefusalKind, type Stage } from "@kaninabe/contract/plan";
import type { Built } from "../permission/built.ts";
import { rolesFor } from "../permission/step.ts";
import type { CommitOutcome, DbFailure, RpcReturn } from "../ports/index.ts";
import { classifyDbFailure, commitOfDbError } from "../refusal/index.ts";
import type { ActionError } from "../result/index.ts";

/** The database closes an unknown condition as one that does not hold, so the caller never sees the difference. */
export function errorOf({ plan, step }: Built, kind: RefusalKind, reason: string): ActionError {
  if (kind === "forbidden") return { kind, event: plan.id, role: rolesFor(step).join() };
  return { kind: "guard_unsatisfied", event: plan.id, blockedBy: kind === "guard" ? "guard" : "state", reason: reason === "guard_unknown" ? "guard_unsatisfied" : reason };
}

/** Whether a decision about a transition has this stage at all. */
const hasStage = (stage: Stage): boolean => SHAPE_ORDER.transition.some((one) => one === stage);

/** A failure that is no refusal of this operation is a system failure, with what its code says about the commit. */
const errorOfFailure = (set: PlanSet, built: Built, failure: DbFailure): ActionError => {
  const found = classifyDbFailure(failure, set, built.plan.id);
  if (found === undefined || ("stage" in found && !hasStage(found.stage))) return { kind: "temporarily_unavailable", commit: commitOfDbError(failure.sqlstate) };
  if (found.kind === "misconfigured") return { kind: "misconfigured", commit: "not_committed" };
  if (found.kind === "invariant") return { kind: "invariant_violated", invariant: found.invariant, ...(found.edge === undefined ? {} : { edge: found.edge }) };
  return errorOf(built, found.kind, found.word ?? (found.kind === "guard" ? "guard_unsatisfied" : found.stage));
};

/** Whether the database answered with the row that was asked for, in the state that was asked for. */
const isTheResult = ({ plan, stateColumn }: Built, id: string, value: RpcReturn): boolean => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const found = new Map<string, unknown>(Object.entries(value));
  return found.get("id") === id && found.get(stateColumn) === plan.result.state;
};

/** The error that the answer of the database means, or null when the change was made. An answer that says something else than what was asked leaves open what was written. */
export function errorOfOutcome(set: PlanSet, built: Built, id: string, outcome: CommitOutcome<RpcReturn>): ActionError | null {
  if (outcome.outcome === "refused") return errorOfFailure(set, built, outcome.failure);
  if (outcome.outcome === "committed") return isTheResult(built, id, outcome.value) ? null : { kind: "temporarily_unavailable", commit: "unknown" };
  return { kind: "temporarily_unavailable", commit: outcome.commit === "not_committed" ? "not_committed" : "unknown" };
}
