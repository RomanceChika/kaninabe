import type { GuardData, GuardValue, PlanSet } from "@kaninabe/contract/plan";
import { rolesOf } from "@kaninabe/runtime/actor";
import { createExecutor, FactError } from "@kaninabe/runtime/executor";
import { decideAffordance, decideStep, type AffordanceDecision, type StepFacts } from "@kaninabe/runtime/permission";
import { describe, expect, it } from "vitest";
import { ANN, BOB, COPIES, untyped } from "../../actor/__tests__/world.ts";
import { ACTORS, FORMS, isBorrower, LOAN, NOW, plan, read, RETURN, row, setWith, step, stepWith, transitions, WHO, without, type Row, type Who } from "./world.ts";

// packages/runtime/SPEC.md RT-071 to RT-081: the decision about a step, and what a screen hears of it.

const set = setWith();
const idOf = (who: Who): string | null => ({ librarian: BOB, chief: BOB, borrower: ANN, stranger: BOB, former: ANN, unknown: ANN, anonymous: null, system: null })[who];
const decide = (who: Who, facts: Partial<StepFacts> = {}, changed = step) => decideStep(plan, changed, rolesOf(set, ACTORS[who]), { row: row(), expected: { expected_status: "on_loan" }, now: NOW, actorId: idOf(who), ...facts });
const shown = (who: Who, given: Row | null = row(), now: string | null = NOW, from: PlanSet = set): AffordanceDecision => decideAffordance(from, RETURN, ACTORS[who], { row: given, now });
const refusal = (kind: string, stage: string, reason: string, roles: readonly string[] = []) => ({ allowed: false, kind, stage, reason, roles });
const HIDDEN = refusal("forbidden", "role", "role_forbidden", ["librarian", "member"]);
const late = "2027-01-01T00:00:00Z";

describe("decideStep", () => {
  it("RT-071 gives the first refusal of role, premise, state and guard", () => {
    const all = { status: "returned", due_at: late, borrower_id: BOB };
    expect(decide("former", { row: row(all) })).toStrictEqual(HIDDEN);
    expect(decide("borrower", { row: row(all) })).toStrictEqual(HIDDEN);
    expect(decide("librarian", { row: null })).toStrictEqual(refusal("conflict", "premise", "target_missing"));
    expect(decide("librarian", { row: row(all) })).toStrictEqual(refusal("conflict", "premise", "stale"));
    expect(decide("librarian", { row: row(all), expected: { expected_status: "returned" } })).toStrictEqual(refusal("conflict", "state", "invalid_from"));
    expect(decide("librarian", { row: row({ due_at: late }) })).toStrictEqual(refusal("guard", "guard", "guard_unsatisfied"));
    if (step.rules.kind !== "transition") throw new Error("the step of the library is a transition");
    const lose = { ...step, rules: { ...step.rules, event: "loan.lose" } };
    for (const given of [null, row({ status: "lost" })]) expect(decide("librarian", { row: given }, lose), "whoever may see it, and may never do it").toStrictEqual(refusal("forbidden", "role", "role_forbidden", ["chief"]));
  });
  it("RT-071 control: the same person with every fact in order is allowed", () => {
    expect(decide("librarian")).toMatchObject({ allowed: true });
  });

  it("RT-072 a read rule with a condition needs the target, and a target that is hidden answers as one that is not there", () => {
    const gone = decide("stranger", { row: null });
    expect(gone).toStrictEqual(HIDDEN);
    for (const status of ["on_loan", "overdue", "returned", "lost"]) expect(decide("stranger", { row: row({ status }) }), status).toStrictEqual(gone);
    expect(decide("borrower", { row: null })).toStrictEqual(gone);
    const always: GuardData = { kind: "compare", path: "actor.id", op: "==", rhs: { kind: "path", path: "actor.id" } };
    expect(decide("borrower", { row: null }, { ...step, visibleTo: [{ by: ["member"], when: always }] })).toStrictEqual(HIDDEN);
    expect(decide("borrower", {}, { ...step, visibleTo: [] })).toStrictEqual(HIDDEN);
    expect(decide("borrower", { row: without("borrower_id") })).toStrictEqual(HIDDEN);
    expect(decide("borrower", { row: row({ borrower_id: null }) })).toStrictEqual(HIDDEN);
    expect(decide("borrower", {}, { ...step, visibleTo: [{ by: ["librarian"], when: null }] })).toStrictEqual(HIDDEN);
  });
  it("RT-072 control: one rule that holds is enough, whichever of them it is", () => {
    const never: GuardData = { kind: "compare", path: "actor.id", op: "==", rhs: { kind: "literal", value: LOAN } };
    expect(decide("borrower")).toMatchObject({ allowed: true });
    for (const visibleTo of [[{ by: ["member"], when: never }, { by: ["member"], when: isBorrower }], [{ by: ["member"], when: isBorrower }, { by: ["member"], when: never }], [{ by: ["member"], when: never }, { by: ["member"], when: null }], [{ by: ["librarian", "member"], when: null }]]) expect(decide("borrower", {}, { ...step, visibleTo })).toMatchObject({ allowed: true });
  });

  it("RT-073 a refusal of the role names everybody who may ever do it, and not only who may from this state", () => {
    expect(decide("borrower", { row: row({ status: "overdue" }), expected: { expected_status: "overdue" } })).toStrictEqual(HIDDEN);
    expect(decide("anonymous")).toStrictEqual(HIDDEN);
  });
  it("RT-073 control: a refusal of another kind names no role", () => {
    expect(decide("librarian", { row: null })).toMatchObject({ roles: [] });
  });

  it("RT-074 a target that has another state than the one that was seen is stale, also when either is missing", () => {
    for (const expected of [{ expected_status: "overdue" }, {}, { status: "on_loan" }, Object.create({ expected_status: "on_loan" })]) expect(decide("librarian", { expected })).toStrictEqual(refusal("conflict", "premise", "stale"));
    for (const given of [without("status"), Object.create(row())]) for (const expected of [{}, { expected_status: "on_loan" }]) expect(decide("librarian", { row: given, expected })).toStrictEqual(refusal("conflict", "premise", "stale"));
    expect(decide("borrower", { row: row({ status: "overdue" }) }), "stale comes before the state, also for whoever may not do it from there").toStrictEqual(refusal("conflict", "premise", "stale"));
    const two = { expectedKeys: ["expected_status", "expected_due_at"] };
    expect(decideStep(two, step, rolesOf(set, ACTORS.librarian), { row: row(), expected: { expected_status: "on_loan", expected_due_at: late }, now: NOW, actorId: BOB })).toStrictEqual(refusal("conflict", "premise", "stale"));
  });
  it("RT-074 control: without a seen state nothing is stale", () => {
    expect(decide("librarian", { expected: null })).toMatchObject({ allowed: true });
  });

  it("RT-075 never permits on a fact that is missing", () => {
    const open = { expected: null };
    for (const facts of [{ row: without("due_at") }, { now: null }, { row: row({ due_at: null }) }, { row: row({ due_at: "soon" }) }]) expect(decide("librarian", { ...open, ...facts })).toStrictEqual(refusal("guard", "guard", "guard_unknown"));
    for (const given of [without("status"), row({ status: null }), row({ status: 1 }), row({ status: "gone" })]) expect(decide("librarian", { ...open, row: given })).toStrictEqual(refusal("conflict", "state", "invalid_from"));
    for (const given of [row(), row({ borrower_id: null }), without("borrower_id")]) expect(decide("borrower", { ...open, row: given, actorId: null })).toStrictEqual(HIDDEN);
    const elsewhere = { ...step, guardFacts: step.guardFacts.map((fact) => (fact.variable === "loan.due_at" ? { ...fact, source: { kind: "external" as const, ref: "book.due_at" } } : fact)) };
    expect(decide("librarian", {}, elsewhere)).toStrictEqual(refusal("guard", "guard", "guard_unknown"));
  });
  it("RT-075 control: with the same facts present it permits", () => {
    expect(decide("librarian", { expected: null })).toMatchObject({ allowed: true });
  });

  it("RT-076 an allowed step says the next state and the effects of the row that fired", () => {
    if (step.rules.kind !== "transition") throw new Error("the step of the library is a transition");
    const notifies = { ...step, rules: { ...step.rules, machine: { ...step.rules.machine, transitions: transitions.map((one, at) => (at === 0 ? { ...one, effects: ["notify"] } : one)) } } };
    expect(decide("borrower", {}, notifies)).toStrictEqual({ allowed: true, permit: {}, nextState: "returned", effects: ["notify"] });
    expect(decide("librarian", { row: row({ status: "overdue" }), expected: { expected_status: "overdue" } })).toStrictEqual({ allowed: true, permit: {}, nextState: "returned", effects: [] });
  });
  it("RT-076 control: a refused step has no permit", () => {
    expect(Object.keys(decide("stranger")).sort()).toStrictEqual(["allowed", "kind", "reason", "roles", "stage"]);
  });

  it("RT-077 stops for a step that is no transition, and for roles that the runtime did not resolve", () => {
    for (const rules of [{ kind: "create", table: { entity: "loan", rules: [{ by: "librarian" }] } }, { kind: "delete", table: { entity: "loan", rules: [{ by: "librarian" }] } }, { kind: "update", table: { entity: "loan", rules: [{ by: "librarian", fields: ["due_at"] }] } }] as const) expect(() => decide("librarian", {}, { ...step, rules })).toThrow(`a ${rules.kind} step is not built yet`);
    expect(() => decideStep(plan, step, untyped({ roles: ["librarian"] }), { row: row(), expected: null, now: NOW, actorId: BOB })).toThrow("not a set of roles");
  });
  it("RT-077 control: the roles that `rolesOf` gave are read", () => {
    expect(decideStep(plan, step, rolesOf(set, ACTORS.librarian), { row: row(), expected: null, now: NOW, actorId: BOB })).toMatchObject({ allowed: true });
  });
});

const STATES = ["on_loan", "overdue", "returned", "lost"];
const DUE = ["2027-01-10T00:00:00Z", "2027-01-05T09:00:00Z", late];
/** What the rules of the library say, written by hand. */
const mayReturn = (who: Who, status: string, due: string, borrower: string): boolean => {
  if (who === "librarian" || who === "chief") return status === "overdue" || (status === "on_loan" && due === DUE[0]);
  return (who === "borrower" || who === "stranger") && idOf(who) === borrower && status === "on_loan" && due === DUE[0];
};
const cases = WHO.flatMap((who) => STATES.flatMap((status) => DUE.flatMap((due_at) => [ANN, BOB].map((borrower_id) => ({ who, given: { status, due_at, borrower_id }, may: mayReturn(who, status, due_at, borrower_id) })))));

describe("decideAffordance", () => {
  it("RT-078 says what the executor decides, for every person, state, date and borrower", async () => {
    expect(cases).toHaveLength(192);
    const run = createExecutor(set).decide(RETURN);
    for (const { who, given, may } of cases) {
      const title = JSON.stringify([who, given]);
      const decided = await run({ facts: { readFields: async () => given }, clock: { now: () => new Date(NOW) } }, { actor: ACTORS[who], input: { id: LOAN, expected_status: given.status } });
      expect(decided.ok, title).toBe(may);
      const told = shown(who, given);
      expect(told.allowed, title).toBe(may);
      if (decided.ok || told.allowed) continue;
      const { kind, stage, reason } = told;
      const error = kind === "forbidden" ? { kind, event: RETURN, role: "librarian,member" } : { kind: "guard_unsatisfied", event: RETURN, blockedBy: stage, reason };
      expect(decided.error, title).toStrictEqual(error);
    }
  });
  it("RT-078 control: some of these cases are allowed, and most are not", () => {
    expect(cases.filter(({ may }) => may)).toHaveLength(18);
  });

  it("RT-079 a refusal is settled when no condition is open for want of a fact", () => {
    const told = (decision: AffordanceDecision) => (decision.allowed ? "allowed" : `${decision.stage} ${decision.reason} ${decision.settled}`);
    expect(told(shown("anonymous", null, null))).toBe("role role_forbidden true");
    expect(told(shown("stranger"))).toBe("role role_forbidden true");
    expect(told(shown("borrower", null, null, stepWith({ visibleTo: [{ by: ["librarian"], when: null }] })))).toBe("role role_forbidden true");
    expect(told(shown("borrower", row({ borrower_id: null })))).toBe("role role_forbidden true");
    expect(told(shown("borrower", row({ status: "overdue" })))).toBe("role role_forbidden true");
    expect(told(shown("borrower", row(), NOW, stepWith({ visibleTo: [{ by: ["chief"], when: null }] })))).toBe("role role_forbidden true");
    expect(told(shown("librarian", row({ status: "returned" }), null))).toBe("state invalid_from true");
    expect(told(shown("librarian", row({ status: null })))).toBe("state invalid_from true");
    expect(told(shown("librarian", row({ due_at: late })))).toBe("guard guard_unsatisfied true");
    expect(told(shown("librarian", row({ due_at: null })))).toBe("guard guard_unknown true");
  });
  it("RT-079 control: a missing row, column or time leaves the refusal open", () => {
    const told = (decision: AffordanceDecision) => (decision.allowed ? "allowed" : `${decision.stage} ${decision.reason} ${decision.settled}`);
    expect(told(shown("librarian", null))).toBe("premise target_missing false");
    expect(told(shown("borrower", null))).toBe("role role_forbidden false");
    expect(told(shown("borrower", without("borrower_id")))).toBe("role role_forbidden false");
    expect(told(shown("librarian", without("status")))).toBe("state invalid_from false");
    expect(told(shown("librarian", without("due_at")))).toBe("guard guard_unknown false");
    expect(told(shown("librarian", row(), null))).toBe("guard guard_unknown false");
    expect(told(shown("librarian", row({ due_at: null }), null)), "also where the fact would not help").toBe("guard guard_unknown false");
    const never: GuardData = { kind: "compare", path: "actor.id", op: "==", rhs: { kind: "literal", value: LOAN } };
    for (const visibleTo of [[{ by: ["member"], when: never }, { by: ["member"], when: isBorrower }], [{ by: ["member"], when: isBorrower }, { by: ["member"], when: never }]]) expect(told(shown("borrower", without("borrower_id"), NOW, stepWith({ visibleTo })))).toBe("role role_forbidden false");
  });

  it("RT-080 a value in another form than its column has is a fault, and no answer", () => {
    for (const [type, { bad }] of Object.entries(FORMS)) {
      const typed = setWith({ reads: [{ ...read, fields: ["status", "due_at", "borrower_id", "extra"], types: { ...read.types, extra: untyped(type) } }] });
      for (const value of bad) expect(() => shown("librarian", row({ extra: untyped<GuardValue>(value) }), NOW, typed), `${type} ${String(value)}`).toThrow(FactError);
    }
    expect(() => shown("anonymous", row({ due_at: "soon" }))).not.toThrow();
    for (const who of ["anonymous", "former", "system", "unknown"] as const) expect(shown(who, row({ due_at: "soon" }), "soon"), "whoever may never do it is told so first, as the executor does").toMatchObject({ allowed: false, kind: "forbidden", settled: true });
    for (const now of FORMS["timestamp with time zone"]?.bad ?? []) expect(() => shown("librarian", row(), untyped(now)), String(now)).toThrow(FactError);
    for (const given of [undefined, "row", 1, true, [row()]]) expect(() => decideAffordance(set, RETURN, ACTORS.librarian, { row: untyped(given), now: NOW }), String(given)).toThrow(FactError);
    expect(() => shown("librarian", row({ due_at: "a secret" }))).toThrow(/^loans\.due_at came in a form that its type does not have$/u);
    expect(() => shown("librarian", row(), "a secret")).toThrow(/^(?!.*secret)/u);
    let turns = 0;
    const turning = Object.defineProperty({ ...row() }, "borrower_id", { enumerable: true, get: () => { turns += 1; return turns === 1 ? BOB : ANN; } });
    expect(shown("borrower", turning), "each value is read once").toMatchObject({ allowed: false, kind: "forbidden" });
    let looks = 0;
    const facts = { now: NOW, get row() { looks += 1; return looks === 1 ? row({ borrower_id: BOB }) : row(); } };
    expect(decideAffordance(set, RETURN, ACTORS.borrower, facts), "and so is the row").toMatchObject({ allowed: false, kind: "forbidden" });
    expect(shown("librarian", Object.create(row())), "an inherited column is none").toMatchObject({ allowed: false, reason: "invalid_from", settled: false });
  });
  it("RT-080 control: the forms of each type are taken, a column that no plan names is not looked at", () => {
    for (const [type, { good }] of Object.entries(FORMS)) {
      const typed = setWith({ reads: [{ ...read, fields: ["status", "due_at", "borrower_id", "extra"], types: { ...read.types, extra: untyped(type) } }] });
      for (const value of good) expect(shown("librarian", row({ extra: value }), NOW, typed), `${type} ${String(value)}`).toMatchObject({ allowed: true });
    }
    expect(shown("librarian", row({ item_label: untyped<GuardValue>({}) }))).toMatchObject({ allowed: true });
  });

  it("RT-081 an affordance is frozen, names the operation, and holds no permit", () => {
    const decision = shown("librarian");
    if (!decision.allowed) throw new Error(decision.reason);
    expect(decision.affordance).toStrictEqual({ operation: RETURN, fields: null });
    expect(Object.isFrozen(decision.affordance)).toBe(true);
    for (const [title, copy] of COPIES) expect(() => decideAffordance(set, RETURN, untyped(copy(ACTORS.librarian)), { row: row(), now: NOW }), title).toThrow("not an actor");
  });
  it("RT-081 control: a refusal has no affordance", () => {
    expect(shown("stranger")).toStrictEqual({ allowed: false, kind: "forbidden", stage: "role", reason: "role_forbidden", settled: true });
    expect(transitions).toHaveLength(3);
  });
});
