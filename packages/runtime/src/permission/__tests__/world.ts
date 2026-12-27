import type { GuardData, GuardValue, PlanSet, RunPlan, RunRead, RunStep, TransitionDef } from "@kaninabe/contract/plan";
import type { Actor } from "@kaninabe/runtime/actor";
import { forgeActor } from "@kaninabe/runtime/actor/forge";
import { ANN, BOB, claims, nightly, roles } from "../../actor/__tests__/world.ts";

export const RETURN = "loan.return_item";
export const LOAN = "0a1b2c3d-0000-4000-8000-000000000001";
export const NOW = "2027-01-05T09:00:00.000Z";

/** A loan of a library. Whoever borrowed it may bring it back while it is not due, and a librarian at any state that has a way back. */
export const transitions: readonly TransitionDef[] = [
  { event: RETURN, from: ["on_loan"], to: "returned", by: ["librarian", "member"], guard: { kind: "compare", path: "loan.due_at", op: ">", rhs: { kind: "path", path: "now" }, as: "datetime" }, guardSource: "due_at > now", effects: [] },
  { event: RETURN, from: ["overdue"], to: "returned", by: ["librarian"], otherwiseForbidden: "it is late", effects: [] },
  { event: "loan.lose", from: ["on_loan"], to: "lost", by: ["chief"], effects: [] },
];
export const isBorrower: GuardData = { kind: "compare", path: "loan.borrower_id", op: "==", rhs: { kind: "path", path: "actor.id" } };

export const step: RunStep = {
  op: RETURN,
  alias: "loan",
  label: "return",
  aggregate: "loan",
  repeat: false,
  self: false,
  rules: { kind: "transition", machine: { machine: "loan", states: ["on_loan", "overdue", "returned", "lost"], initial: "on_loan", final: ["returned", "lost"], transitions }, event: RETURN, stateFrom: { kind: "external", ref: "loan.status" } },
  visibleTo: [{ by: ["librarian"], when: null }, { by: ["member"], when: isBorrower }],
  guardFacts: [
    { variable: "loan.due_at", source: { kind: "external", ref: "loan.due_at" } },
    { variable: "loan.borrower_id", source: { kind: "external", ref: "loan.borrower_id" } },
    { variable: "now", source: { kind: "now" } },
    { variable: "actor.id", source: { kind: "actor" } },
  ],
  roleFacts: [],
  claimFacts: [{ role: "librarian", field: "is_librarian" }],
  unresolvableRoles: [],
  inputKeys: ["id", "expected_status"],
};

export const read: RunRead = { entity: "loan", table: "loans", idFrom: { kind: "input", step: 0, field: "id" }, fields: ["status", "due_at", "borrower_id"], types: { status: "text", due_at: "timestamp with time zone", borrower_id: "uuid" } };

export const plan: RunPlan = {
  id: RETURN,
  label: "return",
  entry: "human",
  rpc: "apply_loan_transition",
  call: {
    kind: "named",
    params: [
      { name: "p_id", source: { kind: "input_target_id" } },
      { name: "p_expected_status", source: { kind: "expected_state", ref: "expected_status" } },
      { name: "p_next_state", source: { kind: "next_state", state: "returned" } },
      { name: "p_event_id", source: { kind: "event_id", event: RETURN } },
    ],
  },
  reads: [read],
  expectedKeys: ["expected_status"],
  steps: [step],
  invariantHooks: [],
  computes: [],
  result: { entity: "loan", idFrom: { kind: "input", step: 0, field: "id" }, state: "returned" },
  attributes: { destructive: false, bulk: false },
};

export const setWith = (changed: Partial<RunPlan> = {}, set: Partial<PlanSet> = {}): PlanSet => ({
  version: 2,
  queries: {},
  operations: { [RETURN]: { ...plan, ...changed } },
  functions: { apply_loan_transition: { identity: true, onBehalfOf: false, params: ["p_id", "p_expected_status", "p_next_state", "p_event_id"] } },
  roles,
  mfa: null,
  systemEntries: [nightly],
  actorPolicy: null,
  invariantMessages: [{ match: "loans_one_open", invariant: "INV-LOAN-001" }],
  ...set,
});
/** The plan set with another step, and with other parts of the plan beside it. */
export const stepWith = (changed: Partial<RunStep>, beside: Partial<RunPlan> = {}): PlanSet => setWith({ ...beside, steps: [{ ...step, ...changed }] });

export type Row = Readonly<Record<string, GuardValue>>;
/** A loan of Ann's that is not due. */
export const row = (changed: Row = {}): Row => ({ status: "on_loan", due_at: "2027-01-10T00:00:00+00:00", borrower_id: ANN, ...changed });
export const without = (column: string): Row => Object.fromEntries(Object.entries(row()).filter(([name]) => name !== column));

export const ACTORS: Readonly<Record<"librarian" | "chief" | "borrower" | "stranger" | "former" | "unknown" | "anonymous" | "system", Actor>> = {
  librarian: forgeActor.human(BOB, claims({ is_librarian: true })),
  chief: forgeActor.human(BOB, claims({ rank: "chief" })),
  borrower: forgeActor.human(ANN, claims()),
  stranger: forgeActor.human(BOB, claims()),
  former: forgeActor.human(ANN, claims({ status: "left" })),
  unknown: forgeActor.human(ANN, null),
  anonymous: forgeActor.anonymous(),
  system: forgeActor.system({ ...nightly, operations: [RETURN] }, ANN),
};
export type Who = keyof typeof ACTORS;
export const WHO: readonly Who[] = ["librarian", "chief", "borrower", "stranger", "former", "unknown", "anonymous", "system"];

/** Values that the type of a column refuses, and values that it takes. */
export const FORMS: Readonly<Record<string, { readonly good: readonly GuardValue[]; readonly bad: readonly unknown[] }>> = {
  uuid: { good: [ANN, null], bad: [ANN.toUpperCase(), `${ANN}\n`, "", 1, true, [ANN]] },
  text: { good: ["", "on_loan", "0", null], bad: [1, true, ["on_loan"], {}] },
  boolean: { good: [true, false, null], bad: ["true", "yes", 1, 0] },
  integer: { good: [0, -2147483648, 2147483647, null], bad: [1.5, "1", 2147483648, -2147483649, Number.NaN, Number.POSITIVE_INFINITY, true] },
  bigint: { good: [0, 9007199254740991, null], bad: [9007199254740992, 1.5, "1", Number.NaN] },
  numeric: { good: [1.5, "12", "12345678901234567890.12", "-0.1", null], bad: ["NaN", "Infinity", "1e3", "", " 1", ".5", "1.", Number.NaN, Number.POSITIVE_INFINITY, true, ["12"]] },
  date: { good: ["2028-02-29", null], bad: ["2027-02-29", "2027-1-1", "0000-01-01", "2027-01-01T00:00:00Z", "", 5, ["2027-01-01"]] },
  "timestamp with time zone": {
    good: ["2027-01-10T00:00:00Z", "2027-01-10T00:00:00.123456+00:00", null],
    bad: ["2027-01-10T09:00:00+09:00", "2027-01-10T00:00:00-00:00", "2027-01-10T00:00:00", "2027-01-10 00:00:00+00", "2027-02-30T00:00:00Z", "infinity", "soon", "2027-01-10T00:00:00Z\n", 5, ["2027-01-10T00:00:00Z"]],
  },
};
