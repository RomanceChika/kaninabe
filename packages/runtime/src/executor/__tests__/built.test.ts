import type { ClaimFact, FactSource, FunctionSignature, GuardData, GuardFact, MachineTable, PlanSet, RunParam, RunParamSource, RunPlan, RunRead, RunStep, SqlScalarType, TransitionDef, VisibilityRule } from "@kaninabe/contract/plan";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createExecutor, PlanVersionError } from "@kaninabe/runtime/executor";
import { decideAffordance } from "@kaninabe/runtime/permission";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { untyped } from "../../actor/__tests__/world.ts";
import { NOT_BUILT } from "../../permission/built.ts";
import { ACTORS, isBorrower, LOAN, NOW, plan, read, RETURN, row, setWith, step, stepWith, transitions } from "../../permission/__tests__/world.ts";

// packages/runtime/SPEC.md RT-082 to RT-084 and RT-093: a plan that this version does not run stops before anything is read.

const params = (...changed: readonly RunParam[]): Partial<RunPlan> => ({ call: { kind: "named", params: changed } });
const { rules } = step;
if (rules.kind !== "transition") throw new Error("the step of the library is a transition");
const to = (state: string): PlanSet => stepWith({ rules: { ...rules, machine: { ...rules.machine, transitions: transitions.map((one, at) => (at === 1 ? { ...one, to: state } : one)) } } });
const target = { kind: "input", step: 0, field: "id" } as const;
const INPUT = "an input that is not the target and the state that was seen";
const OTHER = "a call for another change than the one that is judged";
const FACT = "a fact that is not of the target, the actor or the clock";
const TARGET = "a target that the input does not name";
const ROLE = "a role that the role tables do not have";
const CALL = "a call that does not send the target, the state that was seen, the next state and the event, once each";
const PART = "a part about another target or operation";
const sent = plan.call.kind === "named" ? plan.call.params : [];
const from = (source: RunParamSource): PlanSet => setWith(params(...sent.map((one) => (one.source.kind === source.kind ? { ...one, source } : one))));

const NAME = "a condition on a fact that the plan does not name";
const RULE = "a rule that names an unknown role or state, or none";
const JUDGE = "a condition that is not judged yet";
const FUNCTION = "a function that the set does not describe as it is called";
const lone: GuardData = { kind: "compare", path: "loan.note", op: "==", rhs: { kind: "literal", value: "x" } };
const transition = (changed: Partial<TransitionDef>): PlanSet => stepWith({ rules: { ...rules, machine: { ...rules.machine, transitions: transitions.map((one, at) => (at === 1 ? { ...one, ...changed } : one)) } } });
const guarded = (guard: GuardData): PlanSet => transition({ guard });
const typed = (types: Readonly<Record<string, SqlScalarType>>): PlanSet => setWith({ reads: [{ ...read, types: { ...read.types, ...types } }] });
/** A guard of the library that compares the column with a literal, or with another column, both of the given types. */
type Compared = readonly [type: SqlScalarType, op: string, beside: string | number | { readonly type: SqlScalarType }, as?: string];
const comparing = ([type, op, beside, as]: Compared): PlanSet => {
  const other = typeof beside === "object";
  const guard: GuardData = untyped({ kind: "compare", path: "loan.left", op, rhs: other ? { kind: "path", path: "loan.right" } : { kind: "literal", value: beside }, ...(as === undefined ? {} : { as }) });
  const names = ["left", "right"];
  return {
    ...setWith({
      reads: [{ ...read, fields: [...read.fields, ...names], types: { ...read.types, left: type, right: other ? beside.type : type } }],
      steps: [{ ...step, guardFacts: [...step.guardFacts, ...names.map((name) => ({ variable: `loan.${name}`, source: { kind: "external", ref: `loan.${name}` } as const }))], rules: { ...rules, machine: { ...rules.machine, transitions: transitions.map((one, at) => (at === 1 ? { ...one, guard } : one)) } } }],
    }),
  };
};
const INSTANT = "timestamp with time zone";
/** Comparisons that the engine and the database make alike. */
const ALIKE: readonly Compared[] = [
  ["uuid", "==", LOAN], ["uuid", "!=", { type: "uuid" }], ["text", "<", "b"], ["text", ">=", { type: "text" }], ["boolean", "==", "true"], ["boolean", "!=", "false"], ["boolean", "==", { type: "boolean" }], ["integer", ">", 3], ["bigint", "<=", { type: "integer" }],
  ["date", ">", "2027-01-01"], ["date", "==", { type: "date" }], [INSTANT, "<", "2027-01-01T09:00:00+09:00", "datetime"], [INSTANT, ">", { type: INSTANT }, "datetime"],
];
/** Comparisons that would permit what the database refuses, or refuse everybody. */
const APART: readonly Compared[] = [
  ["numeric", "<=", { type: "numeric" }], ["numeric", "==", "1"], ["numeric", "==", 1], ["numeric", "<=", { type: "numeric" }, "decimal"], [INSTANT, ">", { type: INSTANT }], [INSTANT, ">", "2027-01-01T00:00:00Z"], [INSTANT, ">", "soon", "datetime"], [INSTANT, ">", 5, "datetime"],
  ["date", ">", "2027-01-01", "datetime"], ["date", ">", "soon"], ["date", "==", { type: "text" }], ["text", "==", "x", "datetime"], ["text", "==", 1], ["text", "~", "x"], ["text", "constructor", "x"], ["text", "==", "x", "money"], ["uuid", "<", { type: "uuid" }], ["uuid", "==", "nobody"], ["uuid", "==", { type: "text" }],
  ["boolean", "<", { type: "boolean" }], ["boolean", "==", "yes"], ["boolean", "==", 1], ["integer", "==", "1"], ["integer", "==", 1.5], ["bigint", "==", 9007199254740992], ["integer", "==", { type: "numeric" }], ["integer", "==", { type: "text" }],
];
const described = (changed: Partial<FunctionSignature>): PlanSet => setWith({}, { functions: { [plan.rpc]: { identity: true, onBehalfOf: false, params: sent.map(({ name }) => name), ...changed } } });
/** The plan about a target that goes by the name of the actor. `id`: what the name of the actor's id is taken from. */
const ofActors = (id: FactSource): PlanSet => {
  const renamed: RunStep = JSON.parse(JSON.stringify({ ...step, alias: "actor" }).replaceAll(/loan\.(?=status|due_at|borrower_id)/gu, "actor."));
  const guardFacts = renamed.guardFacts.map((one) => (one.variable === "actor.id" ? { ...one, source: id } : one));
  return setWith({ reads: [{ ...read, fields: [...read.fields, "id"], types: { ...read.types, id: "uuid" } }], steps: [{ ...renamed, guardFacts }] });
};
const staying: PlanSet = setWith({
  result: { ...plan.result, state: "on_loan" },
  call: { kind: "named", params: sent.map((one) => (one.source.kind === "next_state" ? { ...one, source: { ...one.source, state: "on_loan" } } : one)) },
  steps: [{ ...step, rules: { ...rules, machine: { ...rules.machine, transitions: [{ event: RETURN, from: ["overdue", "on_loan"], to: "on_loan", by: ["librarian"], effects: [] }] } } }],
});

type Said<T> = Readonly<Record<keyof Required<T>, "stops" | "used" | "shown only">>;
/** What becomes of each field of a plan and of all that is in it: some value of it stops, or it is used as it is, or it is only shown. A field that the contract gets does not compile here until it is said. */
const FIELDS: { readonly plan: Said<RunPlan>; readonly step: Said<RunStep>; readonly read: Said<RunRead>; readonly machine: Said<MachineTable>; readonly transition: Said<TransitionDef>; readonly visibility: Said<VisibilityRule>; readonly fact: Said<GuardFact>; readonly claim: Said<ClaimFact>; readonly param: Said<RunParam>; readonly result: Said<RunPlan["result"]> } = {
  plan: { id: "used", label: "shown only", entry: "stops", rpc: "stops", call: "stops", reads: "stops", expectedKeys: "stops", steps: "stops", invariantHooks: "stops", computes: "stops", result: "stops", attributes: "shown only" },
  step: { op: "stops", alias: "used", label: "shown only", aggregate: "stops", repeat: "stops", self: "stops", rules: "stops", visibleTo: "stops", guardFacts: "stops", roleFacts: "stops", claimFacts: "stops", unresolvableRoles: "stops", inputKeys: "stops" },
  read: { entity: "stops", table: "used", idFrom: "stops", fields: "stops", types: "stops" },
  machine: { machine: "shown only", states: "stops", initial: "shown only", final: "shown only", transitions: "stops" },
  transition: { event: "used", from: "stops", to: "stops", by: "stops", guard: "stops", guardSource: "stops", otherwiseForbidden: "shown only", effects: "stops" },
  visibility: { by: "stops", when: "stops" },
  fact: { variable: "stops", source: "stops" },
  claim: { role: "stops", field: "stops", values: "stops" },
  param: { name: "stops", source: "stops" },
  result: { entity: "stops", idFrom: "stops", state: "stops" },
};
/** The parts of a plan that have these fields. */
const partsOf = (one: RunPlan): Readonly<Record<keyof typeof FIELDS, readonly object[]>> => ({
  plan: [one], step: one.steps, read: one.reads, result: [one.result], param: one.call.kind === "named" ? one.call.params : [],
  machine: one.steps.flatMap(({ rules: found }) => (found.kind === "transition" ? [found.machine] : [])), transition: one.steps.flatMap(({ rules: found }) => (found.kind === "transition" ? found.machine.transitions : [])),
  visibility: one.steps.flatMap(({ visibleTo }) => visibleTo), fact: one.steps.flatMap(({ guardFacts }) => guardFacts), claim: one.steps.flatMap(({ claimFacts }) => claimFacts),
});

const KEPT = Symbol("no value of it stops the operation");
/** The objects of the kinds that are run. For each field: a value that stops the operation, or `KEPT` where another part of the runtime uses it. A field that the contract gets does not compile here until it is said. */
const node = <T extends object>(title: string, put: (one: T) => PlanSet, good: T, wrong: { readonly [F in keyof Required<T>]: unknown }) => ({ title, good: put(good), changed: Object.entries(wrong).filter(([, value]) => value !== KEPT).map(([field, value]) => [`${title}.${field}`, put({ ...good, [field]: value })] as const) });
const known = (variable: string) => (source: FactSource): PlanSet => stepWith({ guardFacts: step.guardFacts.map((one) => (one.variable === variable ? { ...one, source } : one)) });
type Kind<T, K> = Extract<T, { readonly kind: K }>;
const NODES = [
  node<Kind<GuardData, "compare">>("compare", guarded, { kind: "compare", path: "loan.due_at", op: "<", rhs: { kind: "path", path: "now" }, as: "datetime" }, { kind: "matches", path: "loan.note", op: "~", rhs: { kind: "path", path: "actor.id" }, as: undefined }),
  node<Kind<Kind<GuardData, "compare">["rhs"], "path">>("rhs path", (rhs) => guarded({ kind: "compare", path: "loan.borrower_id", op: "!=", rhs }), { kind: "path", path: "actor.id" }, { kind: "column", path: "loan.note" }),
  node<Kind<Kind<GuardData, "compare">["rhs"], "literal">>("rhs literal", (rhs) => guarded({ kind: "compare", path: "loan.borrower_id", op: "!=", rhs }), { kind: "literal", value: LOAN }, { kind: "column", value: "x" }),
  node<Kind<GuardData, "in">>("in", guarded, { kind: "in", path: "loan.borrower_id", values: [LOAN] }, { kind: "matches", path: "loan.note", values: ["x"], as: "datetime" }),
  node<Kind<GuardData, "and">>("and", guarded, { kind: "and", left: isBorrower, right: isBorrower }, { kind: "matches", left: lone, right: lone }),
  node<Kind<GuardData, "or">>("or", guarded, { kind: "or", left: isBorrower, right: isBorrower }, { kind: "matches", left: lone, right: lone }),
  node<Kind<GuardData, "not">>("not", guarded, { kind: "not", operand: isBorrower }, { kind: "matches", operand: lone }),
  node<Kind<FactSource, "external">>("external", known("loan.due_at"), { kind: "external", ref: "loan.due_at" }, { kind: "session", ref: "loan.status" }),
  node<Kind<FactSource, "now">>("now", known("now"), { kind: "now" }, { kind: "session" }),
  node<Kind<FactSource, "actor">>("actor", known("actor.id"), { kind: "actor" }, { kind: "session" }),
  node<Kind<RunParamSource, "input_target_id">>("input_target_id", (one) => setWith(params(...sent.map((each, at) => (at === 0 ? { ...each, source: one } : each)))), { kind: "input_target_id" }, { kind: "input_field" }),
  node<Kind<RunParamSource, "expected_state">>("expected_state", (one) => setWith(params(...sent.map((each, at) => (at === 1 ? { ...each, source: one } : each)))), { kind: "expected_state", ref: "expected_status" }, { kind: "computed", ref: "status" }),
  node<Kind<RunParamSource, "next_state">>("next_state", (one) => setWith(params(...sent.map((each, at) => (at === 2 ? { ...each, source: one } : each)))), { kind: "next_state", state: "returned" }, { kind: "computed", state: "lost" }),
  node<Kind<RunParamSource, "event_id">>("event_id", (one) => setWith(params(...sent.map((each, at) => (at === 3 ? { ...each, source: one } : each)))), { kind: "event_id", event: RETURN }, { kind: "computed", event: "loan.lose" }),
  node<Kind<RunRead["idFrom"], "input">>("read id", (idFrom) => setWith({ reads: [{ ...read, idFrom }] }), target, { kind: "actor", step: 1, field: "book_id" }),
  node<Kind<RunPlan["result"]["idFrom"], "input">>("result id", (idFrom) => setWith({ result: { ...plan.result, idFrom } }), target, { kind: "idempotency", step: 1, field: "book_id" }),
  node<typeof rules>("rules", (one) => stepWith({ rules: one }), rules, { kind: "merge", machine: { ...rules.machine, transitions: [] }, event: "loan.lend", stateFrom: { kind: "external", ref: "loan.due_at" } }),
  node<Kind<RunPlan["call"], "named">>("call", (call) => setWith({ call }), { kind: "named", params: sent }, { kind: "stream", params: [] }),
  node<FunctionSignature>("function", described, { identity: true, onBehalfOf: false, params: sent.map(({ name }) => name) }, { identity: false, onBehalfOf: true, params: [] }),
  node<PlanSet>("set", (set) => set, setWith(), { queries: KEPT, version: 3, operations: {}, functions: {}, roles: { ...setWith().roles, gates: {} }, mfa: { scope: "all" }, systemEntries: KEPT, actorPolicy: KEPT, invariantMessages: KEPT }),
];

/** A plan of every form that is not built, with the text that names the form. */
const PLANS: readonly (readonly [string, PlanSet])[] = [
  ["a second factor", setWith({}, { mfa: { scope: "all" } })],
  ["a second factor", setWith({}, { mfa: { scope: "roles", roles: [] } })],
  ["an entry of the system", setWith({ entry: "system" })],
  ["a hook of an invariant", setWith({ invariantHooks: ["INV-LOAN-001"] })],
  ["a computed value", setWith({ computes: ["fee"] })],
  ["another number of steps than one", setWith({ steps: [] })],
  ["another number of steps than one", setWith({ steps: [step, step] })],
  ["another number of reads than one", setWith({ reads: [] })],
  ["another number of reads than one", setWith({ reads: [read, read] })],
  ["a manual call", setWith({ call: { kind: "manual" } })],
  ["a composite call", setWith({ call: { kind: "composite" } })],
  ["a kind that this version does not know", setWith({ call: untyped({ kind: "stream" }) })],
  ["a step that repeats", stepWith({ repeat: true })],
  ["a step on the actor's own row", stepWith({ self: true })],
  ["a role that depends on the target", stepWith({ roleFacts: [{ role: "owner", source: { kind: "external", ref: "loan.borrower_id" } }] })],
  ["a role that nobody can hold", stepWith({ unresolvableRoles: ["owner"] })],
  [FACT, setWith({ reads: [{ ...read, fields: [...read.fields, "loan.borrower_id"], types: { ...read.types, "loan.borrower_id": "uuid" } }], steps: [{ ...step, guardFacts: step.guardFacts.map((one) => (one.variable === "loan.borrower_id" ? { ...one, source: { kind: "external", ref: "loan.loan.borrower_id" } } : one)) }] })],
  ["a fact that is not read", setWith({ reads: [{ ...read, fields: ["status", "due_at"] }] })],
  ["a fact that is not read", setWith({ reads: [{ ...read, fields: ["due_at", "borrower_id"] }] })],
  ["a column that has no form", typed({ due_at: "jsonb" })],
  ...[{}, { extra: "jsonb" as const }].map((more): readonly [string, PlanSet] => ["a column that has no form", setWith({ reads: [{ ...read, fields: [...read.fields, "extra"], types: { ...read.types, ...more } }] })]),
  ["a column that has no form", typed({ due_at: untyped("money") })],
  ["a column that has no form", setWith({ reads: [{ ...read, types: { status: "text", due_at: "timestamp with time zone" } }] })],
  ["a column that has no form", setWith({ reads: [{ ...read, types: Object.create(read.types) }] })],
  ["a state that is no text", typed({ status: "integer" })],
  ...([{ by: ["libraian"] }, { by: [] }, { by: ["librarian", "constructor"] }, { from: [] }, { from: ["overdu"] }, { from: ["overdue", "overdu"] }] satisfies Partial<TransitionDef>[]).map((one): readonly [string, PlanSet] => [RULE, transition(one)]),
  ...[[], [{ by: [], when: null }], [{ by: ["libraian"], when: null }], [...step.visibleTo, { by: ["nobody"], when: null }]].map((visibleTo): readonly [string, PlanSet] => [RULE, stepWith({ visibleTo })]),
  ...step.visibleTo.map((_, left): readonly [string, PlanSet] => [RULE, stepWith({ visibleTo: step.visibleTo.map((one, at) => (at === left ? { ...one, by: ["nobody"] } : one)) })]),
  ...[[], ["on_loan", "returned"], ["on_loan", "overdue"]].map((states): readonly [string, PlanSet] => [RULE, stepWith({ rules: { ...rules, machine: { ...rules.machine, states } } })]),
  [RULE, stepWith({ rules: { ...rules, event: "loan.lend" } })],
  [RULE, setWith({}, { roles: { ...setWith().roles, gates: { librarian: [] } } })],
  ["a state that the event leaves in two ways", transition({ from: ["overdue", "on_loan"] })],
  ["a state that the event leaves in two ways", transition({ from: ["on_loan"], by: ["chief"] })],
  ["an effect of the transition", transition({ effects: ["notify"] })],
  ...([["loan.borrower_id", { kind: "actor" }], ["actor.id", { kind: "external", ref: "loan.borrower_id" }], ["now", { kind: "external", ref: "loan.due_at" }], ["loan.due_at", { kind: "now" }], ["loan.borrower_id", { kind: "external", ref: "loan.status" }], ["book.due_at", { kind: "external", ref: "loan.due_at" }]] satisfies [string, FactSource][])
    .map(([variable, source]): readonly [string, PlanSet] => ["a fact under the name of another", stepWith({ guardFacts: [...step.guardFacts.filter((one) => one.variable !== variable), { variable, source }] })]),
  ["a fact under the name of another", { ...typed({ now: INSTANT }), operations: { [RETURN]: { ...plan, reads: [{ ...read, fields: [...read.fields, "now"], types: { ...read.types, now: INSTANT } }], steps: [{ ...step, guardFacts: step.guardFacts.map((one) => (one.variable === "now" ? { ...one, source: { kind: "external", ref: "loan.now" } } : one)) }] } } }],
  ["a fact under the name of another", ofActors({ kind: "external", ref: "actor.id" })],
  ["a fact that is named twice", stepWith({ guardFacts: [...step.guardFacts, { variable: "loan.borrower_id", source: { kind: "actor" } }] })],
  ...step.guardFacts.map((left): readonly [string, PlanSet] => [NAME, stepWith({ guardFacts: step.guardFacts.filter((one) => one !== left) })]),
  [NAME, stepWith({ visibleTo: step.visibleTo.map((one) => (one.when === null ? one : { ...one, when: lone })) })],
  [NAME, stepWith({ visibleTo: [...step.visibleTo, { by: ["chief"], when: lone }] })],
  ...([lone, { kind: "not", operand: lone }, { kind: "and", left: isBorrower, right: lone }, { kind: "or", left: lone, right: isBorrower }, { kind: "in", path: "loan.note", values: ["x"] }] satisfies GuardData[]).map((guard): readonly [string, PlanSet] => [NAME, guarded(guard)]),
  [JUDGE, transition({ guardSource: "due_at > now" })],
  [JUDGE, transition({ guard: untyped(null) })],
  [JUDGE, stepWith({ visibleTo: [...step.visibleTo, untyped({ by: ["chief"] })] })],
  ...APART.map((one): readonly [string, PlanSet] => [JUDGE, comparing(one)]),
  [JUDGE, guarded(untyped({ kind: "compare", path: "loan.due_at", op: "==", rhs: { kind: "column", path: "loan.due_at" }, as: "datetime" }))],
  [JUDGE, guarded({ kind: "in", path: "loan.borrower_id", values: [LOAN, "nobody"] })],
  [JUDGE, guarded({ kind: "in", path: "loan.borrower_id", values: [] })],
  [JUDGE, guarded({ kind: "in", path: "loan.due_at", values: ["2027-01-01T00:00:00Z"] })],
  ...([
    { kind: "contains", path: "loan.due_at", ref: "actor.id" }, { kind: "compare", path: "loan.due_at", op: "==", rhs: { kind: "literal", value: "1" }, as: "decimal" }, { kind: "in", path: "loan.due_at", values: ["1"], as: "decimal" }, { kind: "in", path: "loan.due_at", values: [] },
    { kind: "and", left: isBorrower, right: { kind: "in", path: "loan.due_at", values: [] } }, { kind: "or", left: { kind: "in", path: "loan.due_at", values: [] }, right: isBorrower }, untyped({ kind: "matches", path: "loan.due_at" }),
  ] satisfies GuardData[]).map((guard): readonly [string, PlanSet] => [JUDGE, guarded(guard)]),
  ["a state that stays as it is", staying],
  ["a state that stays as it is", transition({ from: ["overdue", "returned"] })],
  [FUNCTION, setWith({ rpc: "constructor" })],
  [FUNCTION, setWith({}, { functions: {} })],
  [FUNCTION, setWith({}, { functions: Object.create(setWith().functions) })],
  [FUNCTION, described({ identity: false })],
  [FUNCTION, described({ onBehalfOf: true })],
  ...[["p_id"], [...sent.map(({ name }) => name), "p_note"], ["p_a", "p_b", "p_c", "p_d"]].map((names): readonly [string, PlanSet] => [FUNCTION, described({ params: names })]),
  [PART, setWith({ reads: [{ ...read, entity: "book" }] })],
  [PART, setWith({ result: { ...plan.result, entity: "book" } })],
  [PART, stepWith({ aggregate: "book" })],
  [PART, stepWith({ op: "loan.lose" })],
  [ROLE, stepWith({ claimFacts: [{ role: "owner", field: "is_librarian" }] })],
  [ROLE, stepWith({ claimFacts: [{ role: "librarian", field: "employed" }] })],
  [ROLE, stepWith({ claimFacts: [{ role: "librarian", field: "is_librarian", values: ["true"] }] })],
  [FACT, stepWith({ guardFacts: [...step.guardFacts, { variable: "x", source: { kind: "external", ref: "book.due_at" } }] })],
  [FACT, stepWith({ guardFacts: [...step.guardFacts, { variable: "x", source: { kind: "predicted", value: "on_loan" } }] })],
  [FACT, stepWith({ guardFacts: [...step.guardFacts, { variable: "x", source: { kind: "input", step: 0, field: "id" } }] })],
  [FACT, stepWith({ guardFacts: [...step.guardFacts, { variable: "x", source: { kind: "external", ref: "loans.due_at" } }] })],
  [FACT, stepWith({ guardFacts: [...step.guardFacts, { variable: "x", source: { kind: "session", field: "status" } }] })],
  ["a step that is no transition (create)", stepWith({ rules: { kind: "create", table: { entity: "loan", rules: [] } } })],
  ["a step that is no transition (update)", stepWith({ rules: { kind: "update", table: { entity: "loan", rules: [] } } })],
  ["a step that is no transition (delete)", stepWith({ rules: { kind: "delete", table: { entity: "loan", rules: [] } } })],
  ["a kind that this version does not know", stepWith({ rules: untyped({ kind: "merge" }) })],
  ["a state that is not of the target", stepWith({ rules: { ...rules, stateFrom: { kind: "predicted", value: "on_loan" } } })],
  ["a state that is not of the target", stepWith({ rules: { ...rules, stateFrom: { kind: "external", ref: "book.status" } } })],
  [TARGET, setWith({ reads: [{ ...read, idFrom: { kind: "actor" } }] })],
  [TARGET, setWith({ reads: [{ ...read, idFrom: { ...target, field: "book_id" } }] })],
  [TARGET, setWith({ reads: [{ ...read, idFrom: { ...target, step: 1 } }] })],
  [TARGET, setWith({ result: { ...plan.result, idFrom: { kind: "idempotency" } } })],
  [INPUT, setWith({ expectedKeys: [] })],
  [INPUT, setWith({ expectedKeys: ["expected_status", "expected_due_at"] })],
  [INPUT, setWith({ expectedKeys: ["expected_due_at"] })],
  [INPUT, stepWith({ inputKeys: ["id"] })],
  [INPUT, stepWith({ inputKeys: ["id", "id"] })],
  [INPUT, stepWith({ inputKeys: ["id", "expected_status", "note"] })],
  [OTHER, setWith({ result: { ...plan.result, state: "lost" } })],
  [OTHER, setWith({ result: { ...plan.result, state: null } })],
  [OTHER, to("lost")],
  [OTHER, from({ kind: "event_id", event: "loan.lose" })],
  [OTHER, from({ kind: "next_state", state: "lost" })],
  [OTHER, from({ kind: "expected_state", ref: "expected_due_at" })],
  ...["p_actor_id", "p_actor_roles", "p_on_behalf_of"].map((name): readonly [string, PlanSet] => ["a call that sends who acts as a parameter", setWith(params(...sent.map((one, at) => (at === 0 ? { ...one, name } : one))))]),
  [CALL, setWith(params())],
  ...sent.map((left): readonly [string, PlanSet] => [CALL, setWith(params(...sent.filter((one) => one !== left)))]),
  ...sent.map((again): readonly [string, PlanSet] => [CALL, setWith(params(...sent, { ...again, name: "p_again" }))]),
  [CALL, setWith(params(...sent.map((one) => ({ ...one, name: "p_id" }))))],
  [CALL, setWith(params(...sent.map((one) => (one.source.kind === "expected_state" ? { ...one, source: { kind: "input_target_id" } as const } : one))))],
  ...([
    { kind: "idempotency_key" }, { kind: "effects", effects: [] }, { kind: "write_effects" }, { kind: "input_field", field: "id" }, { kind: "input_values", fields: [] },
    { kind: "input_changes", fields: [] }, { kind: "computed", field: "fee", ref: "fee" }, { kind: "not_written", field: "fee", contract: "untouched" }, { kind: "on_behalf_of" },
  ] satisfies RunParamSource[]).map((source): readonly [string, PlanSet] => [CALL, setWith(params(...sent, { name: "p_more", source }))]),
];

const entrances = (set: PlanSet): readonly (() => unknown)[] => [
  () => createExecutor(set).runPlan(RETURN),
  () => createExecutor(set).decide(RETURN),
  () => decideAffordance(set, RETURN, ACTORS.librarian, { row: row(), now: NOW }),
];

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../../..");
const contract = join(root, "packages/contract/src/plan/index.ts");
const built = join(root, "packages/runtime/src/permission/built.ts");

/** The codes of the errors in the list of what is built, when one text of the contract is another. */
const errorsWith = (before: string, after: string): number[] => {
  const text = readFileSync(contract, "utf8");
  if (!text.includes(before)) throw new Error("the contract does not hold this text");
  const base = ts.readConfigFile(join(root, "tsconfig.base.json"), ts.sys.readFile);
  const options: ts.CompilerOptions = { ...ts.convertCompilerOptionsFromJson(base.config?.compilerOptions ?? {}, root).options, noEmit: true, types: [] };
  const host = ts.createCompilerHost(options);
  const kept = host.getSourceFile.bind(host);
  host.getSourceFile = (name, version, onError, create) => (name === contract ? ts.createSourceFile(name, text.replace(before, after), version, true) : kept(name, version, onError, create));
  const program = ts.createProgram([built], options, host);
  return ts.getPreEmitDiagnostics(program, program.getSourceFile(built)).map(({ code }) => code);
};

describe("a plan that is not built", () => {
  it("RT-082 stops at each of the three ways in, before a command is given", () => {
    for (const [what, set] of PLANS) for (const enter of entrances(set)) expect(enter, what).toThrow(new Error(`the plan ${RETURN} has ${what}, which is not built yet`));
  });
  it("RT-082 a condition of who may see the target is held to the same as a guard", () => {
    const moved = PLANS.flatMap(([what, set]) => {
      const [found] = set.operations[RETURN]?.steps ?? [];
      const when = found?.rules.kind === "transition" ? found.rules.machine.transitions[1]?.guard : undefined;
      if (what !== JUDGE || found === undefined || !when) return [];
      return [setWith({ ...set.operations[RETURN], steps: [{ ...found, rules, visibleTo: [...step.visibleTo, { by: ["chief"], when }] }] })];
    });
    expect(moved.length).toBeGreaterThan(APART.length);
    for (const set of moved) for (const enter of entrances(set)) expect(enter).toThrow(JUDGE);
  });
  it("RT-082 a condition that lost the column it compares with is not judged by another column in its place", () => {
    const lost = [{ path: "loan.borrower_id" }, { path: "loan.due_at", as: "datetime" }].map((one): GuardData => untyped({ kind: "compare", op: "==", rhs: { kind: "path" }, ...one }));
    for (const when of lost) for (const set of [guarded(when), stepWith({ visibleTo: [...step.visibleTo, { by: ["chief"], when }] })]) for (const enter of entrances(set)) expect(enter, JSON.stringify(when)).toThrow(NAME);
  });
  it("RT-082 a flag that the plan lost is not read as false", () => {
    for (const [what, set] of [["a step that repeats", stepWith({ repeat: untyped(undefined) })], ["a step on the actor's own row", stepWith({ self: untyped(null) })], [FUNCTION, described({ onBehalfOf: untyped(undefined) })]] as const) for (const enter of entrances(set)) expect(enter, what).toThrow(what);
  });
  it("RT-082 a fixed value is of the type of its column, up to the last value that the type has", () => {
    for (const [type, value, stops] of [["integer", 2147483647, false], ["integer", -2147483648, false], ["integer", 2147483648, true], ["integer", -2147483649, true], ["bigint", 2147483648, false]] as const) for (const enter of entrances(comparing([type, "<", value]))) (stops ? expect(enter, String(value)) : expect(enter, String(value)).not).toThrow(stops ? JUDGE : undefined);
  });
  it("RT-082 every form in the list of what is not built has a plan above, and the other way round", () => {
    expect([...new Set(PLANS.map(([what]) => what))].sort()).toStrictEqual([...NOT_BUILT].sort());
  });
  it("RT-082 of every field of a plan and of its parts, some value stops, or the table says why none does", () => {
    const parts = partsOf(plan);
    const stopped = (part: keyof typeof FIELDS, field: string): boolean =>
      PLANS.some(([, set]) => {
        const changed = set.operations[RETURN];
        const found = changed === undefined ? [] : partsOf(changed)[part];
        return found.length === parts[part].length && found.some((one, at) => {
          const whole = parts[part][at] ?? {};
          return [...new Set([field, ...Object.keys({ ...whole, ...one })])].every((key) => (JSON.stringify(Reflect.get(one, key)) === JSON.stringify(Reflect.get(whole, key))) === (key !== field));
        });
      });
    for (const part of ["plan", "step", "read", "machine", "transition", "visibility", "fact", "claim", "param", "result"] as const) for (const [field, said] of Object.entries(FIELDS[part])) expect([part, field, stopped(part, field)]).toStrictEqual([part, field, said === "stops"]);
  });
  it("RT-082 of every field of the objects that a condition, a source, a call and the set are made of, some value stops", () => {
    for (const { title, good, changed } of NODES) {
      for (const enter of entrances(good)) expect(enter, title).not.toThrow();
      for (const [field, set] of changed) for (const enter of entrances(set)) expect(enter, field).toThrow();
    }
  });
  it("RT-082 control: the plan of the library is built, and a set with another plan that is not is held", () => {
    for (const enter of entrances(setWith())) expect(enter).not.toThrow();
    for (const enter of entrances(setWith({}, { operations: { [RETURN]: plan, other: { ...plan, id: "other", call: { kind: "manual" } } } }))) expect(enter).not.toThrow();
  });
  it("RT-082 control: conditions that the database judges alike, other names for a fact, and rows of other events do not stop", () => {
    for (const one of ALIKE) for (const enter of entrances(comparing(one))) expect(enter, JSON.stringify(one)).not.toThrow();
    for (const enter of entrances(guarded({ kind: "in", path: "loan.due_at", values: ["2027-01-01T00:00:00Z"], as: "datetime" }))) expect(enter).not.toThrow();
    const bare = stepWith({ guardFacts: [...step.guardFacts, { variable: "status", source: { kind: "external", ref: "loan.status" } }] });
    for (const enter of entrances(bare)) expect(enter, "a fact may go by the name of its column").not.toThrow();
    const other: TransitionDef = { event: "loan.lend", from: ["returned", "gone"], to: "nowhere", by: ["nobody"], guard: { kind: "contains", path: "loan.tags", ref: "actor.id" }, effects: ["notify"] };
    for (const enter of entrances(stepWith({ rules: { ...rules, machine: { ...rules.machine, transitions: [...transitions, other] } } }))) expect(enter, "what another event says does not matter").not.toThrow();
    for (const enter of entrances(ofActors({ kind: "actor" }))) expect(enter).not.toThrow();
    for (const claimFacts of [[], [{ role: "chief", field: "rank", values: ["chief", "head"] }], [{ role: "member", field: "status", values: ["active"] }]]) for (const enter of entrances(stepWith({ claimFacts }))) expect(enter).not.toThrow();
  });
  it("RT-082 a role of everybody who signed in is no ground for a claim when the set has none, or asks nothing for it", () => {
    for (const authenticated of [null, { role: "member", condition: null }]) {
      const roles = { ...setWith().roles, authenticated };
      for (const enter of entrances(setWith({}, { roles }))) expect(enter).not.toThrow();
      const asking = setWith({ steps: [{ ...step, claimFacts: [{ role: "member", field: "status", values: ["active"] }] }] }, { roles });
      for (const enter of entrances(asking)) expect(enter).toThrow(ROLE);
    }
  });

  it("RT-083 stops for an operation that the set does not have, or has under the name of another", () => {
    for (const id of ["loan.lose", "constructor", "__proto__", ""]) {
      expect(() => createExecutor(setWith()).runPlan(id)).toThrow(`there is no operation ${id}`);
      expect(() => decideAffordance(setWith(), id, ACTORS.librarian, { row: row(), now: NOW })).toThrow(`there is no operation ${id}`);
    }
    for (const enter of entrances(setWith({}, { operations: Object.create({ [RETURN]: plan }) }))) expect(enter).toThrow(`there is no operation ${RETURN}`);
    for (const enter of entrances(setWith({ id: "loan.lose" }))) expect(enter).toThrow(`there is no operation ${RETURN}`);
  });
  it("RT-083 control: finds the operation by its id", () => {
    expect(createExecutor(setWith()).runPlan(RETURN)).toBeTypeOf("function");
  });

  it("RT-084 a plan set of another version makes no executor and no answer for a screen", () => {
    for (const version of [1, 3, "2", undefined]) {
      const set = setWith({}, { version: untyped(version) });
      expect(() => createExecutor(set), String(version)).toThrow(PlanVersionError);
      expect(() => decideAffordance(set, RETURN, ACTORS.librarian, { row: row(), now: NOW }), String(version)).toThrow(PlanVersionError);
    }
  });
  it("RT-084 control: this version makes one", () => {
    expect(Object.keys(createExecutor(setWith())).sort()).toStrictEqual(["decide", "runPlan"]);
  });

  it("RT-093 a kind that is added to the plan does not compile until this version says whether it is built", () => {
    expect(errorsWith("{ readonly kind: 'manual' }", "{ readonly kind: 'manual' } | { readonly kind: 'stream' }")).toStrictEqual([2345]);
    expect(errorsWith("export type StepRules =", "export type StepRules = | { readonly kind: 'merge' }")).toStrictEqual([2345]);
  });
  it("RT-093 control: with the kinds of today it compiles", () => {
    expect(errorsWith("", "")).toStrictEqual([]);
  });
});
