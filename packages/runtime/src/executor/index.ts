// The entry `@kaninabe/runtime/executor` (interface book, section 22): the one way in which an operation runs. It asks for the decision, and calls the database only after a yes.
import type { GuardValue, OperationShape, PlanSet, RunParam } from "@kaninabe/contract/plan";
import { shapeOf } from "../actor/identity.ts";
import { rolesOf, type Actor, type WireIdentity } from "../actor/index.ts";
import { identityOf } from "../actor/seal.ts";
import type { Permit } from "../engine/index.ts";
import { builtPlan, checkVersion, type Built } from "../permission/built.ts";
import { factsOf, timeOf } from "../permission/facts.ts";
import { decideStep, refusedByRole } from "../permission/step.ts";
import type { Clock, FactReader, RpcCaller } from "../ports/index.ts";
import type { ActionResult, Result } from "../result/index.ts";
import { errorOf, errorOfOutcome } from "./answer.ts";
import { invalid, takeInput, type Taken } from "./input.ts";

export { PlanVersionError } from "../permission/built.ts";
export { FactError } from "../permission/facts.ts";

export interface RunPlanDeps {
  readonly facts: FactReader;
  readonly rpc: RpcCaller;
  readonly clock: Clock;
}
export interface RunPlanCommand<I> {
  readonly actor: Actor;
  readonly input: I;
  readonly idempotencyKey?: string;
}
export interface PlanResult {
  readonly id: string;
  readonly state: string | null;
}
export interface StepAllowed {
  readonly step: number;
  readonly op: string;
  readonly kind: OperationShape;
  readonly permit: Permit;
  readonly nextState: string | null;
  readonly effects: readonly string[];
  readonly fields: readonly string[] | null;
}
export interface Decided {
  readonly identity: WireIdentity;
  readonly decisions: readonly StepAllowed[];
  readonly idempotencyKey: string;
}
type Input = Readonly<Record<string, GuardValue>>;
export interface Executor<S extends PlanSet> {
  runPlan<K extends keyof S["operations"] & string>(id: K): (deps: RunPlanDeps, command: RunPlanCommand<Input>) => Promise<ActionResult<PlanResult>>;
  decide<K extends keyof S["operations"] & string>(id: K): (deps: Pick<RunPlanDeps, "facts" | "clock">, command: RunPlanCommand<Input>) => Promise<ActionResult<Decided>>;
}

/** The shape of the input, the roles that need no row, the facts, and the decision. The first refusal is the answer, and what comes after it is not asked. */
async function decideWith(set: PlanSet, built: Built, deps: Pick<RunPlanDeps, "facts" | "clock">, command: RunPlanCommand<Input>): Promise<Result<{ readonly decided: Decided; readonly taken: Taken }, Extract<ActionResult<never>, { ok: false }>["error"]>> {
  const { plan, step, read, seenKey } = built;
  const { actor, input, idempotencyKey } = command; // each once: whoever is judged is the one whose id travels
  const known = shapeOf(actor);
  if (idempotencyKey !== undefined) return invalid("idempotencyKey", "unknown", `${plan.id} takes no key: the state that was seen tells a second call apart`);
  const taken = takeInput(built, input);
  if (!taken.ok) return taken;
  const { id, seen } = taken.value;
  const roles = rolesOf(set, actor);
  const never = refusedByRole(step, roles);
  if (never !== null) return { ok: false, error: errorOf(built, never.kind, never.reason) };
  const row = factsOf(read, await deps.facts.readFields(read.table, id, read.fields));
  const decision = decideStep(plan, step, roles, { row, expected: { [seenKey]: seen }, now: timeOf(deps.clock.now().toJSON()), actorId: known.kind === "human" ? known.id : null });
  if (!decision.allowed) return { ok: false, error: errorOf(built, decision.kind, decision.reason) };
  const { permit, nextState, effects } = decision;
  return { ok: true, value: { taken: taken.value, decided: { identity: identityOf(actor), decisions: [{ step: 0, op: step.op, kind: "transition", permit, nextState, effects, fields: null }], idempotencyKey: id } } };
}

/** `builtPlan` lets four kinds of source through, and each gives a text that was checked or that the plan holds. */
const argumentOf = ({ name, source }: RunParam, { id, seen }: Taken): readonly [string, string] => {
  if (source.kind === "input_target_id") return [name, id];
  if (source.kind === "expected_state") return [name, seen];
  if (source.kind === "next_state") return [name, source.state];
  if (source.kind === "event_id") return [name, source.event];
  throw new Error(`a parameter from ${source.kind} is not built yet`);
};

/** Throws for a plan set of another version. `runPlan(id)` and `decide(id)` throw for a plan that this version does not run, before anyone calls it. */
export function createExecutor<S extends PlanSet>(set: S): Executor<S> {
  checkVersion(set);
  return {
    decide: (id) => {
      const built = builtPlan(set, id);
      return async (deps, command) => {
        const found = await decideWith(set, built, deps, command);
        return found.ok ? { ok: true, value: found.value.decided } : found;
      };
    },
    runPlan: (id) => {
      const built = builtPlan(set, id);
      return async (deps, command) => {
        const found = await decideWith(set, built, deps, command);
        if (!found.ok) return found;
        const { taken, decided } = found.value;
        const args = Object.fromEntries(built.params.map((param) => argumentOf(param, taken)));
        const error = errorOfOutcome(set, built, taken.id, await deps.rpc.call(built.plan.rpc, args, decided.identity));
        return error === null ? { ok: true, value: { id: taken.id, state: built.plan.result.state } } : { ok: false, error };
      };
    },
  };
}
