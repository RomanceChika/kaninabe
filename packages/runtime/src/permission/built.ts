// Internal to the runtime: which plans this version runs. Everything that a plan can say and that is not built stops here, before anything is read,
// so that nothing which a spec wrote is left out in silence. The unit that builds a form takes its row away.
import { PARAMS, PLAN_VERSION, type FactSource, type PlanSet, type RunParam, type RunPlan, type RunRead, type RunStep, type StepRules } from "@kaninabe/contract/plan";
import { conditionFault } from "./conditions.ts";
import { isChecked } from "./facts.ts";

export class PlanVersionError extends Error {}

/** Every form that a plan can have and that this version does not run. A form that is not in this list does not compile below. */
export const NOT_BUILT = [
  "a second factor",
  "an entry of the system",
  "a hook of an invariant",
  "a computed value",
  "another number of steps than one",
  "another number of reads than one",
  "a manual call",
  "a composite call",
  "a step that repeats",
  "a step on the actor's own row",
  "a role that depends on the target",
  "a role that the role tables do not have",
  "a role that nobody can hold",
  "a fact that is not of the target, the actor or the clock",
  "a fact that is not read",
  "a column that has no form",
  "a state that is no text",
  "a rule that names an unknown role or state, or none",
  "a state that the event leaves in two ways",
  "an effect of the transition",
  "a fact that is named twice",
  "a fact under the name of another",
  "a condition that is not judged yet",
  "a condition on a fact that the plan does not name",
  "a step that is no transition (create)",
  "a step that is no transition (update)",
  "a step that is no transition (delete)",
  "a state that is not of the target",
  "a target that the input does not name",
  "a part about another target or operation",
  "an input that is not the target and the state that was seen",
  "a call that does not send the target, the state that was seen, the next state and the event, once each",
  "a call that sends who acts as a parameter",
  "a call for another change than the one that is judged",
  "a function that the set does not describe as it is called",
  "a state that stays as it is",
  "a kind that this version does not know",
] as const;
type NotBuilt = (typeof NOT_BUILT)[number];

type Transition = Extract<StepRules, { kind: "transition" }>;

/** A plan of one transition of one row, whose state the caller has seen. */
export interface Built {
  readonly plan: RunPlan;
  readonly step: RunStep;
  readonly read: RunRead;
  readonly rules: Transition;
  readonly params: readonly RunParam[];
  readonly stateColumn: string;
  /** The key of the input that holds the state that the caller saw. */
  readonly seenKey: string;
}

/** The column of a fact of the target of a step, or undefined for a fact of anything else. */
export const columnOf = ({ alias }: RunStep, source: FactSource): string | undefined => {
  if (source.kind !== "external") return undefined;
  const [entity, column, ...more] = source.ref.split(".");
  return entity === alias && more.length === 0 ? column : undefined;
};

/** Compiles only while every kind has a case before it. */
const unlisted = (_kind: never): NotBuilt => "a kind that this version does not know";

const callFault = ({ call }: RunPlan): NotBuilt | undefined => {
  switch (call.kind) {
    case "named":
      return undefined;
    case "manual":
      return "a manual call";
    case "composite":
      return "a composite call";
    default:
      return unlisted(call);
  }
};

const rulesFault = ({ rules }: RunStep): NotBuilt | undefined => {
  switch (rules.kind) {
    case "transition":
      return undefined;
    case "create":
    case "update":
    case "delete":
      return `a step that is no transition (${rules.kind})`;
    default:
      return unlisted(rules);
  }
};

const isTheTarget = (from: RunRead["idFrom"] | RunPlan["result"]["idFrom"]): boolean => from.kind === "input" && from.step === 0 && from.field === "id";

/** Whether every role that the step takes from the actor is one that `rolesOf` finds on its own. */
const areGlobal = ({ roles: { claims, authenticated } }: PlanSet, { claimFacts }: RunStep): boolean =>
  claimFacts.every(({ role, field, values }) =>
    [...claims, ...(authenticated === null || authenticated.condition === null ? [] : [{ role: authenticated.role, condition: authenticated.condition }])].some((ground) => ground.role === role && ground.condition.field === field && JSON.stringify(ground.condition.values) === JSON.stringify(values)));

const planFault = (set: PlanSet, plan: RunPlan): NotBuilt | undefined => {
  if (set.mfa !== null) return "a second factor";
  if (plan.entry !== "human") return "an entry of the system";
  if (plan.invariantHooks.length > 0) return "a hook of an invariant";
  if (plan.computes.length > 0) return "a computed value";
  if (plan.steps.length !== 1) return "another number of steps than one";
  if (plan.reads.length !== 1) return "another number of reads than one";
  return callFault(plan);
};

const stepFault = (set: PlanSet, step: RunStep): NotBuilt | undefined => {
  if (step.repeat !== false) return "a step that repeats";
  if (step.self !== false) return "a step on the actor's own row";
  if (step.roleFacts.length > 0) return "a role that depends on the target";
  if (!areGlobal(set, step)) return "a role that the role tables do not have";
  if (step.unresolvableRoles.length > 0) return "a role that nobody can hold";
  if (step.guardFacts.some(({ source }) => source.kind !== "now" && source.kind !== "actor" && columnOf(step, source) === undefined)) return "a fact that is not of the target, the actor or the clock";
  return rulesFault(step);
};

const sameKeys = (keys: readonly string[], wanted: readonly string[]): boolean => keys.length === wanted.length && wanted.every((key) => keys.includes(key));

/** Whether the call sends each of the four things that say which change is made, under a name of its own. */
const SENT: readonly RunParam["source"]["kind"][] = ["event_id", "expected_state", "input_target_id", "next_state"];
const sendsEach = (params: readonly RunParam[]): boolean =>
  sameKeys(params.map(({ source }) => source.kind), SENT) && new Set(params.map(({ name }) => name)).size === SENT.length;

/** Whether the call asks for the change that is judged: the same event, the same state after it, and the state that was seen. */
const asksForTheSame = (params: readonly RunParam[], { machine, event }: Transition, state: string | null, seenKey: string): boolean =>
  machine.transitions.every((row) => row.event !== event || row.to === state) &&
  params.every(({ source }) => {
    if (source.kind === "event_id") return source.event === event;
    if (source.kind === "next_state") return source.state === state;
    return source.kind !== "expected_state" || source.ref === seenKey;
  });

/** Every plan set is checked here first, whoever holds it. */
export function checkVersion({ version }: { readonly version: unknown }): void {
  if (version !== PLAN_VERSION) throw new PlanVersionError(`the plans have version ${String(version)}, and this runtime reads version ${PLAN_VERSION}`);
}

/** Whether everything that a condition or the state is taken from is among the columns that are read. */
const readsAll = ({ step, read, stateColumn }: Built): boolean =>
  [stateColumn, ...step.guardFacts.flatMap(({ source }) => columnOf(step, source) ?? [])].every((column) => read.fields.includes(column));

/** Whether every column that is read has a type whose form is checked. */
const areChecked = ({ fields, types }: RunRead): boolean => fields.every((field) => Object.hasOwn(types, field) && isChecked(types[field]));

const readFault = (built: Built): NotBuilt | undefined => {
  const { read, rules, stateColumn } = built;
  if (!readsAll(built)) return "a fact that is not read";
  if (!areChecked(read)) return "a column that has no form";
  if (read.types[stateColumn] !== "text") return "a state that is no text";
  return rules.machine.transitions.some(({ event, effects }) => event === rules.event && effects.length > 0) ? "an effect of the transition" : undefined;
};

/** What is wrong with the rows of the event and with who may see the target. A name that nothing has would refuse everybody, as if the business did. */
const tableFault = (set: PlanSet, { step, rules: { machine, event } }: Built): NotBuilt | undefined => {
  const rows = machine.transitions.filter((row) => row.event === event);
  const left = rows.flatMap(({ from }) => from);
  const areKnown = (names: readonly string[], known: readonly string[]): boolean => names.length > 0 && names.every((name) => known.includes(name));
  const areRoles = [rows, step.visibleTo].every((rulesOf) => rulesOf.length > 0 && rulesOf.every(({ by }) => areKnown(by, Object.keys(set.roles.gates))));
  if (!areRoles || !rows.every(({ from, to }) => areKnown([...from], machine.states) && machine.states.includes(to))) return "a rule that names an unknown role or state, or none";
  return new Set(left).size === left.length ? undefined : "a state that the event leaves in two ways";
};

/** Whether the row that is read, the step and the answer are about one target of one operation. */
const isOneTarget = ({ plan, step, read }: Built): boolean => step.op === plan.id && read.entity === step.aggregate && plan.result.entity === step.aggregate;

/** Whether the function takes what is sent, and who acts, and nothing else. */
const isDescribed = (set: PlanSet, { plan, params }: Built): boolean => {
  const signature = Object.hasOwn(set.functions, plan.rpc) ? set.functions[plan.rpc] : undefined;
  return signature !== undefined && signature.identity && signature.onBehalfOf === false && sameKeys(signature.params, params.map(({ name }) => name));
};

/** Whether a second call finds the state that the first one left, and not the one that was seen. */
const movesOn = ({ plan, rules }: Built): boolean => !rules.machine.transitions.some(({ event, from }) => event === rules.event && from.some((state) => state === plan.result.state));

const callFaultOf = (set: PlanSet, built: Built): NotBuilt | undefined => {
  const { plan, rules, params, seenKey } = built;
  if (params.some(({ name }) => name.startsWith(`${PARAMS.prefix}actor_`) || name === PARAMS.onBehalfOf)) return "a call that sends who acts as a parameter";
  if (!sendsEach(params)) return "a call that does not send the target, the state that was seen, the next state and the event, once each";
  if (!asksForTheSame(params, rules, plan.result.state, seenKey)) return "a call for another change than the one that is judged";
  if (!isDescribed(set, built)) return "a function that the set does not describe as it is called";
  return movesOn(built) ? undefined : "a state that stays as it is";
};

const bindingFault = (set: PlanSet, built: Built): NotBuilt | undefined => {
  const { plan, step, read, rules, seenKey } = built;
  if (!isOneTarget(built)) return "a part about another target or operation";
  if (!isTheTarget(read.idFrom) || !isTheTarget(plan.result.idFrom)) return "a target that the input does not name";
  if (!sameKeys(plan.expectedKeys, [seenKey]) || !sameKeys(step.inputKeys, ["id", seenKey])) return "an input that is not the target and the state that was seen";
  return readFault(built) ?? tableFault(set, built) ?? conditionFault(step, read, rules) ?? callFaultOf(set, built);
};

/** The parts of a plan of the one shape that is built, or undefined. */
const partsOf = (plan: RunPlan): Built | undefined => {
  const [step] = plan.steps;
  const [read] = plan.reads;
  if (step?.rules.kind !== "transition" || read === undefined || plan.call.kind !== "named") return undefined;
  const { rules } = step;
  const stateColumn = columnOf(step, rules.stateFrom);
  return stateColumn === undefined ? undefined : { plan, step, read, rules, params: plan.call.params, stateColumn, seenKey: `expected_${stateColumn}` };
};

/** The operation `id`, when this version runs all that its plan says. Throws otherwise: a plan that is not built is a fault, and no refusal. */
export function builtPlan(set: PlanSet, id: string): Built {
  checkVersion(set);
  const plan = Object.hasOwn(set.operations, id) ? set.operations[id] : undefined;
  if (plan?.id !== id) throw new Error(`there is no operation ${id}`);
  const parts = partsOf(plan);
  const fault: NotBuilt | undefined = planFault(set, plan) ?? plan.steps.map((step) => stepFault(set, step)).find((one) => one !== undefined) ?? (parts === undefined ? "a state that is not of the target" : bindingFault(set, parts));
  if (parts === undefined || fault !== undefined) throw new Error(`the plan ${id} has ${String(fault)}, which is not built yet`);
  return parts;
}
