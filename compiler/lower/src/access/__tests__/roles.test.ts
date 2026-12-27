import { describe, expect, it } from "vitest";
import type { Aggregate, CompleteSpec, Role } from "@kaninabe/spec/model";
import { aggregate, at, clerk, desk, entityOf, event, isLibrarian, librarian, loansOf, machine, member, planned, read, reads, ref, role, specOf, staff, status } from "./library.ts";

// C-08a, arch/v3/interfaces.md section 13: who holds which role, and by what.

const TABLE = { schema: "base", name: "staff_members" };
const both = (roles: readonly Role[], aggregates: readonly Aggregate[] = [staff]): CompleteSpec => specOf(roles, aggregates);
const claimed = (values: readonly string[] | null): Role => role("clerk", { claim: { aggregate: ref(staff), field: ref(desk), values } });

describe("the grounds", () => {
  it("PA-003 every role has its ground, used or not, in the order of the spec", () => {
    expect(planned(both([member, clerk, librarian])).plan.roles).toStrictEqual([
      { id: "member", ground: { g: "actor_row", actorTable: TABLE, claim: null }, gates: [] },
      { id: "clerk", ground: { g: "claim", actorTable: TABLE, field: "desk", values: ["front", "archive"] }, gates: [] },
      { id: "librarian", ground: { g: "claim", actorTable: TABLE, field: "is_librarian", values: null }, gates: [] },
    ]);
  });

  it("PA-003 control: the claim decides the field and the values, and an empty list stays an empty list", () => {
    const grounds = [["back"], [], null].map((values) => planned(both([claimed(values)])).plan.roles[0]?.ground);
    expect(grounds).toStrictEqual([["back"], [], null].map((values) => ({ g: "claim", actorTable: TABLE, field: "desk", values })));
    expect(planned(both([])).plan.roles).toStrictEqual([]);
  });

  it("PA-003 the values of a claim are data and stay letter for letter, for SQL and at run time", () => {
    const values = ["front' or true; --", " Front ", "FRONT", "", "$1", "a,b", "\\"];
    const { roles, roleTables } = planned(both([claimed(values)])).plan;
    expect(roles[0]?.ground).toStrictEqual({ g: "claim", actorTable: TABLE, field: "desk", values: ["front' or true; --", " Front ", "FRONT", "", "$1", "a,b", "\\"] });
    expect(roleTables.claims).toStrictEqual([{ role: "clerk", condition: { field: "desk", values: ["front' or true; --", " Front ", "FRONT", "", "$1", "a,b", "\\"] } }]);
  });
  it("PA-004 a role without a ground that is lowered throws, although no rule uses it", () => {
    for (const kind of ["anonymous", "system", "contextual"] as const) {
      expect(() => planned(both([role("odd", { kind, claim: null })]))).toThrow(`the role odd is of the kind "${kind}"`);
      expect(() => planned(both([librarian, role("odd", { kind })]))).toThrow(`the role odd is of the kind "${kind}"`);
    }
    const unknown: Role = JSON.parse(JSON.stringify({ ...member, id: "odd", kind: "everybody" }));
    expect(() => planned(both([unknown]))).toThrow('the role odd is of the kind "everybody"');
  });

  it("PA-004 a role that implies one, has a binding, or has a claim too many or too few throws", () => {
    expect(() => planned(both([librarian, role("head", { implies: [ref(librarian)] })]))).toThrow("the role head implies a role or has a binding");
    expect(() => planned(both([role("owner", { binding: { value: "borrower_id == actor.id", origin: at("binding") } })]))).toThrow("the role owner implies a role or has a binding");
    expect(() => planned(both([{ ...member, implies: [ref(librarian)] }]))).toThrow("the role member implies a role or has a binding");
    expect(() => planned(both([{ ...member, binding: { value: "borrower_id == actor.id", origin: at("binding") } }]))).toThrow("the role member implies a role or has a binding");
    expect(() => planned(both([role("bare", { claim: null })]))).toThrow("the role bare has no claim");
    expect(() => planned(both([{ ...librarian, kind: "authenticated_default" }]))).toThrow("the role librarian is held by everybody with a row and has a claim");
    expect(() => planned(both([{ ...clerk, kind: "authenticated_default" }]))).toThrow("the role clerk is held by everybody with a row and has a claim");
  });

  it("PA-004 a claim on a row that is not the actor's throws, also on one that says it is and is not in the spec", () => {
    const loan = aggregate("loan", "loans");
    const on = (target: Aggregate): Role => role("odd", { claim: { aggregate: ref(target), field: ref(isLibrarian), values: null } });
    expect(() => planned(both([on(loan)], [staff, loan]))).toThrow("the claim of the role odd is not on the row of the actor");
    expect(() => planned(both([on(aggregate("staff", "visitors", { isActor: true }))]))).toThrow("the claim of the role odd is not on the row of the actor");
    for (const one of [librarian, member]) expect(() => planned(both([one], [loan]))).toThrow(`the role ${one.id} needs the row of an actor`);
  });

  it("PA-004 a role for everybody with a row throws when the row of the actor has states: it would hold for who has left", () => {
    const states = aggregate("staff", "staff_members", { isActor: true, entity: entityOf("staff", [status, isLibrarian]), machines: [machine([])] });
    expect(() => planned(both([member], [states]))).toThrow("the role member is held by everybody with a row, and the row of the actor has states");
    for (const fields of [[status], [desk, status]]) expect(() => planned(both([member], [aggregate("staff", "staff_members", { isActor: true, entity: entityOf("staff", fields) })]))).toThrow("the role member is held by everybody with a row, and the row of the actor has states");
    expect(planned(both([role("head", { claim: { aggregate: ref(states), field: ref(isLibrarian), values: null } })], [states])).plan.roles).toHaveLength(1);
    const present = role("present", { claim: { aggregate: ref(states), field: ref(status), values: ["on_loan"] } });
    expect(planned(both([present], [states])).plan.roles[0]?.ground).toStrictEqual({ g: "claim", actorTable: TABLE, field: "status", values: ["on_loan"] });
    expect(planned(both([member], [staff, aggregate("loan", "loans", { machines: [machine([])] })])).plan.roles).toHaveLength(1);
  });

  it("PA-004 control: the same roles pass with the part that was wrong put right", () => {
    expect(planned(both([librarian, role("head"), { ...member, id: "odd" }])).plan.roles.map(({ id }) => id)).toStrictEqual(["librarian", "head", "odd"]);
    expect(planned(both([], [aggregate("loan", "loans")])).plan.roles).toStrictEqual([]);
  });

  it("PA-005 two actors, two roles for everybody with a row, and one name twice throw", () => {
    expect(() => planned(both([librarian], [staff, aggregate("visitor", "visitors", { isActor: true })]))).toThrow("two aggregates hold the actor");
    expect(() => planned(both([], [aggregate("visitor", "visitors", { isActor: true }), staff]))).toThrow("two aggregates hold the actor");
    expect(() => planned(both([member, librarian, { ...member, id: "guest" }]))).toThrow("two roles are held by everybody with a row of the actor");
    expect(() => planned(both([librarian, clerk, { ...clerk, id: "librarian" }]))).toThrow('"librarian" is written twice');
  });

  it("PA-005 control: one of each passes", () => {
    expect(planned(both([member, librarian, clerk], [aggregate("visitor", "visitors"), staff])).plan.roles).toHaveLength(3);
  });
});

describe("what a role and a rule name", () => {
  it("PA-022 a claim on a field that the row of the actor does not have throws, also when that row has one of the same name", () => {
    const other = { ...isLibrarian };
    for (const claim of [ref(other), ref({ ...desk, name: "is_open" })]) expect(() => planned(both([role("odd", { claim: { aggregate: ref(staff), field: claim, values: null } })]))).toThrow("the row of the actor does not hold");
  });

  it("PA-022 a rule that names another role of the same id throws: it would open the rows to whoever holds that one", () => {
    const everybody = { ...member, id: "librarian" };
    const loan = aggregate("loan", "loans", reads(read("loan_read")));
    expect(() => planned(both([everybody], [staff, loan]))).toThrow("the list of the roles does not hold the librarian that is named here");
    const moved = aggregate("loan", "loans", { machines: [machine([event("return_item", { by: [ref(librarian)] })])] });
    expect(() => planned(both([everybody], [staff, moved]))).toThrow("the list of the roles does not hold the librarian that is named here");
  });

  it("PA-022 control: a claim passes with the field of this row", () => {
    const own = { ...isLibrarian };
    const people = aggregate("staff", "staff_members", { isActor: true, entity: entityOf("staff", [own]) });
    expect(planned(both([role("odd", { claim: { aggregate: ref(people), field: ref(own), values: null } })], [people])).plan.roles).toHaveLength(1);
  });

  it("PA-022 control: a rule and an event pass with the role of this spec", () => {
    const everybody = { ...member, id: "librarian" };
    const loan = aggregate("loan", "loans", { ...reads(read("loan_read", { by: [ref(everybody)] })), machines: [machine([event("return_item", { by: [ref(everybody)] })])] });
    expect(planned(both([everybody], [staff, loan])).plan.tables[1]?.policies).toHaveLength(1);
  });
});

describe("the tables of the runtime", () => {
  it("PA-006 every role holds itself, and has an empty list of gates", () => {
    const { closure, roleTables } = planned(both([member, clerk, librarian])).plan;
    const itself = [["member", ["member"]], ["clerk", ["clerk"]], ["librarian", ["librarian"]]];
    expect([Object.entries(closure), Object.entries(roleTables.implications)]).toStrictEqual([itself, itself]);
    expect(Object.entries(roleTables.gates)).toStrictEqual([["member", []], ["clerk", []], ["librarian", []]]);
    expect(roleTables.authenticated).toStrictEqual({ role: "member", condition: null });
    expect(roleTables.claims).toStrictEqual([{ role: "clerk", condition: { field: "desk", values: ["front", "archive"] } }, { role: "librarian", condition: { field: "is_librarian" } }]);
  });

  it("PA-006 control: the role for everybody with a row is found by its ground, without one nobody holds one, and an empty list of values is no boolean field", () => {
    expect(planned(both([librarian, member])).plan.roleTables.authenticated).toStrictEqual({ role: "member", condition: null });
    const { roleTables } = planned(both([claimed([])])).plan;
    expect(roleTables.authenticated).toBeNull();
    expect(roleTables.claims).toStrictEqual([{ role: "clerk", condition: { field: "desk", values: [] } }]);
  });

  it("PA-006 a role whose name has a meaning in JavaScript is a role like any other", () => {
    const { closure, roleTables } = planned(both([role("constructor"), role("__proto__")])).plan;
    for (const table of [closure, roleTables.implications, roleTables.gates]) expect([Object.keys(table), "toString" in table]).toStrictEqual([["constructor", "__proto__"], false]);
  });

  it("PA-013 a rule that names a role which the spec does not declare throws", () => {
    expect(() => loansOf({ access: { creates: [], writes: [], deletes: [], origin: at("access"), reads: [{ id: "loan_read", by: [ref(role("stranger"))], scope: "all", filters: [], when: null, hidden: [], origin: at("reads") }] } })).toThrow("the list of the roles does not hold the stranger that is named here");
  });
});
