import { describe, expect, it } from "vitest";
import { canFire, evaluateGuard, refusedRole } from "@kaninabe/runtime/engine";
import type { GuardData, GuardEnv, MachineTable, TransitionDef } from "@kaninabe/contract/plan";

// D-04a, arch/v3/interfaces.md section 22 `./engine`: the decision of a transition. Deny by default; the order of the reasons is fixed.

const available: GuardData = { kind: "compare", path: "book.status", op: "==", rhs: { kind: "literal", value: "available" } };

const row = (event: string, from: string[], to: string, by: string[]): TransitionDef => ({ event, from, to, by, effects: [] });

const lend: TransitionDef = { ...row("lend", ["requested"], "lent", ["librarian"]), guard: available, guardSource: "book.status == available", effects: ["notify_member"] };
const bareGuard: TransitionDef = { ...row("reserve", ["requested"], "reserved", ["member"]), guard: available };
const renewLent = row("renew", ["lent"], "lent", ["member"]);
const renewOverdue = row("renew", ["overdue"], "lent", ["librarian"]);

const loan: MachineTable = {
  machine: "loan",
  states: ["requested", "reserved", "lent", "overdue", "returned", "lost"],
  initial: "requested",
  final: ["returned", "lost"],
  transitions: [
    lend,
    bareGuard,
    renewLent,
    renewOverdue,
    row("give_back", ["lent", "overdue"], "returned", ["member", "librarian"]),
    row("close", ["returned", "lost"], "lost", ["librarian"]),
    { ...row("close", ["requested"], "lost", ["librarian"]), otherwiseForbidden: "only a finished loan is closed" },
    { ...row("close", ["reserved"], "lost", ["librarian"]), otherwiseForbidden: "a later reason" },
    row("frozen_out", ["lent"], "lost", []),
  ],
};

const ok: GuardEnv = { "book.status": "available" };
const fire = (event: string, state: string, actorRoles: readonly string[], env: GuardEnv = ok, table: MachineTable = loan) =>
  canFire(table, event, { state, actorRoles, env });

const refused = (reason: string, stage: string, detail: object) => ({ allowed: false, reason, stage, detail });

const empty: MachineTable = { ...loan, transitions: [] };

describe("canFire: an event that is not in the table", () => {
  it.each([
    { title: "a table with rows", table: loan },
    { title: "a table with no row", table: empty },
  ])("RT-004 refuses it as unknown_event, on $title", ({ table }) => {
    expect(fire("burn", "lent", ["librarian"], ok, table)).toStrictEqual(refused("unknown_event", "state", {}));
  });

  it("RT-004 control: the name of a row is decided further", () => {
    expect(fire("lend", "requested", ["librarian"]).allowed).toBe(true);
    for (const name of ["lendd", "len", "LEND", "", "toString", "lend ", " lend", "x_lend", "l_end", "\uFF4Cend"]) expect(fire(name, "requested", ["librarian"])).toStrictEqual(refused("unknown_event", "state", {}));
  });
});

describe("refusedRole: an actor who may fire the event from no state", () => {
  it("RT-004 refusedRole refuses an unknown event as canFire does, even without a role", () => {
    expect(refusedRole(loan, "burn", ["librarian"])).toStrictEqual(refused("unknown_event", "state", {}));
    expect(refusedRole(empty, "lend", [])).toStrictEqual(refused("unknown_event", "state", {}));
  });

  it.each([
    { title: "an actor with no role", event: "renew", roles: [], allowedRoles: ["member", "librarian"] },
    { title: "a role of no row", event: "renew", roles: ["visitor"], allowedRoles: ["member", "librarian"] },
    { title: "a role that differs in case only", event: "lend", roles: ["Librarian"], allowedRoles: ["librarian"] },
    { title: "a role of several rows", event: "close", roles: ["member"], allowedRoles: ["librarian"] },
    { title: "an event that nobody may fire", event: "frozen_out", roles: ["librarian"], allowedRoles: [] },
  ])("RT-005 refuses $title with the roles of all rows, each once, in table order", ({ event, roles, allowedRoles }) => {
    expect(refusedRole(loan, event, roles)).toStrictEqual(refused("role_forbidden", "role", { allowedRoles }));
  });

  // Names that contain a name of the table, or are contained in one.
  const near = (name: string): string[] => ["", name.slice(0, -1), name.slice(1), `${name}_x`, `x_${name}`, `${name} `, ` ${name}`, name.toUpperCase(), name.replace("r", "\uFF52"), "*"];

  it("RT-005 a role that is only near a role of the table opens nothing", () => {
    for (const role of near("librarian")) {
      expect([role, refusedRole(loan, "lend", [role])]).toStrictEqual([role, refused("role_forbidden", "role", { allowedRoles: ["librarian"] })]);
      expect(fire("lend", "requested", [role])).toMatchObject({ allowed: false, reason: "role_forbidden" });
    }
  });

  it("RT-008 a state that is only near a from of the row, or no state of the table, is not left", () => {
    for (const state of [...near("requested"), "burnt"]) {
      expect([state, fire("lend", state, ["librarian"])]).toStrictEqual([state, refused("invalid_from", "state", { expectedFrom: ["requested"] })]);
    }
  });

  it("RT-010 near roles, and a row whose by is empty, are judged on the row as well", () => {
    const table: MachineTable = { ...loan, transitions: [{ ...renewLent, by: ["member", "librarian"] }, { ...renewOverdue, by: ["librarian"] }, row("renew", ["lost"], "lent", [])] };
    for (const role of near("librarian")) {
      expect([role, fire("renew", "overdue", ["member", role], ok, table)]).toStrictEqual([role, refused("role_forbidden", "role", { allowedRoles: ["librarian"] })]);
    }
    expect(fire("renew", "lost", ["librarian"], ok, table)).toStrictEqual(refused("role_forbidden", "role", { allowedRoles: [] }));
    expect(fire("renew", "overdue", ["librarian"], ok, table).allowed).toBe(true);
  });

  it("RT-005 names the roles of every row and not only of the first", () => {
    expect(refusedRole(loan, "renew", ["visitor"])).toStrictEqual(refused("role_forbidden", "role", { allowedRoles: ["member", "librarian"] }));
  });

  it("RT-005 control: with one of those roles nothing is refused", () => {
    expect(refusedRole(loan, "renew", ["visitor", "librarian"])).toBeNull();
  });

  it("RT-006 is null when one row of the event is open to the actor, whether it is the first or a later one", () => {
    expect(refusedRole(loan, "renew", ["member"])).toBeNull();
    expect(refusedRole(loan, "renew", ["librarian"])).toBeNull();
  });

  it("RT-006 control: null is no allowance, and canFire still judges the state, the row and the guard", () => {
    expect(refusedRole(loan, "lend", ["librarian"])).toBeNull();
    expect(fire("lend", "lost", ["librarian"])).toMatchObject({ allowed: false, reason: "invalid_from" });
    expect(fire("lend", "requested", ["librarian"], {})).toMatchObject({ allowed: false, reason: "guard_unknown" });
    expect(fire("renew", "overdue", ["member"])).toMatchObject({ allowed: false, reason: "role_forbidden" });
  });

  it("RT-007 canFire gives that refusal unchanged, whatever the state is and even when it is no state of the table", () => {
    for (const event of ["lend", "renew", "close", "frozen_out"]) {
      const answer = refusedRole(loan, event, ["visitor"]);
      expect(answer).not.toBeNull();
      for (const state of [...loan.states, "burnt", ""]) expect(fire(event, state, ["visitor"], {})).toStrictEqual(answer);
    }
  });

  it("RT-007 control: an actor with a role of the event does learn the state", () => {
    expect(fire("lend", "lost", ["librarian"])).toMatchObject({ reason: "invalid_from" });
    expect(fire("lend", "lost", ["visitor"])).toMatchObject({ reason: "role_forbidden" });
  });
});

describe("canFire: a state that no row of the event leaves", () => {
  it("RT-008 refuses it as invalid_from with the from states of all rows, in table order", () => {
    expect(fire("renew", "returned", ["librarian"])).toStrictEqual(refused("invalid_from", "state", { expectedFrom: ["lent", "overdue"] }));
    expect(fire("close", "lent", ["librarian"])).toMatchObject({ detail: { expectedFrom: ["returned", "lost", "requested", "reserved"] } });
  });

  it("RT-008 names a state that two rows leave once", () => {
    const table: MachineTable = { ...loan, transitions: [renewOverdue, renewLent, { ...renewOverdue, by: ["member"] }] };
    expect(fire("renew", "lost", ["member"], ok, table)).toStrictEqual(refused("invalid_from", "state", { expectedFrom: ["overdue", "lent"] }));
  });

  it("RT-008 a row with an empty from leaves no state", () => {
    const table: MachineTable = { ...loan, transitions: [row("lend", [], "lent", ["librarian"])] };
    expect(fire("lend", "requested", ["librarian"], ok, table)).toStrictEqual(refused("invalid_from", "state", { expectedFrom: [] }));
  });

  it("RT-004 an event whose name is near the names of others is judged by its own rows", () => {
    for (const name of ["renew_all", "ren", "x_renew", "new", "renew ", " renew", "RENEW", "re_new", "\uFF52enew"]) {
      const table: MachineTable = { ...loan, transitions: [row(name, ["lent"], "lent", ["librarian", "member"]), row("renew", ["overdue"], "lent", ["librarian"])] };
      expect(fire("renew", "lent", ["librarian"], ok, table)).toMatchObject({ reason: "invalid_from", detail: { expectedFrom: ["overdue"] } });
      expect(refusedRole(table, "renew", ["member"])).toMatchObject({ reason: "role_forbidden", detail: { allowedRoles: ["librarian"] } });
    }
  });

  it("RT-008 control: a state of one row of the event is decided further", () => {
    expect(fire("close", "requested", ["librarian"]).allowed).toBe(true);
    expect(fire("close", "lent", ["librarian"])).toMatchObject({ reason: "invalid_from" });
  });

  it("RT-009 carries the text of the first row of the event that has one", () => {
    expect(fire("close", "lent", ["librarian"])).toStrictEqual(
      refused("invalid_from", "state", { expectedFrom: ["returned", "lost", "requested", "reserved"], otherwiseForbidden: "only a finished loan is closed" }),
    );
  });

  it("RT-009 control: an event whose rows have no text gives no such field", () => {
    expect(fire("lend", "lent", ["librarian"])).toStrictEqual(refused("invalid_from", "state", { expectedFrom: ["requested"] }));
  });
});

describe("canFire: the role", () => {
  it.each([
    { title: "a role that is not in by", event: "lend", state: "requested", roles: ["member"], allowedRoles: ["librarian"] },
    { title: "an actor with no role", event: "lend", state: "requested", roles: [], allowedRoles: ["librarian"] },
    { title: "a row with an empty by", event: "frozen_out", state: "lent", roles: ["librarian"], allowedRoles: [] },
    { title: "the by of the row that leaves this state", event: "renew", state: "overdue", roles: ["member"], allowedRoles: ["librarian"] },
  ])("RT-010 refuses $title as role_forbidden", ({ event, state, roles, allowedRoles }) => {
    expect(fire(event, state, roles)).toStrictEqual(refused("role_forbidden", "role", { allowedRoles }));
  });

  it("RT-010 judges the row that leaves the state, although another row of the event is open to the actor", () => {
    expect(fire("renew", "lent", ["librarian"])).toStrictEqual(refused("role_forbidden", "role", { allowedRoles: ["member"] }));
  });

  it("RT-010 control: one role of the actor that is in by is enough", () => {
    expect(fire("lend", "requested", ["member", "librarian"]).allowed).toBe(true);
    expect(fire("lend", "requested", ["member"])).toMatchObject({ reason: "role_forbidden" });
  });
});

describe("canFire: an allowed transition", () => {
  it.each([
    { title: "a row with no guard", event: "give_back", state: "overdue", roles: ["member"], env: {}, index: 4 },
    { title: "a row whose guard is true", event: "lend", state: "requested", roles: ["librarian"], env: ok, index: 0 },
    { title: "the row that leaves this state", event: "renew", state: "overdue", roles: ["librarian"], env: {}, index: 3 },
  ])("RT-011 allows $title, with the row and a permit", ({ event, state, roles, env, index }) => {
    const decision = fire(event, state, roles, env);
    expect(decision).toMatchObject({ allowed: true });
    expect(decision.allowed && decision.transition).toStrictEqual(loan.transitions[index]);
    expect(decision.allowed && decision.permit).toBeDefined();
    expect(decision.allowed && decision.permit).not.toBeNull();
  });

  it("RT-011 gives the row itself, with all its fields", () => {
    expect(fire("lend", "requested", ["librarian"])).toStrictEqual({ allowed: true, transition: lend, permit: {} });
  });

  it("RT-011 control: a guard that is not true takes the allowance away", () => {
    expect(fire("lend", "requested", ["librarian"], ok).allowed).toBe(true);
    expect(fire("lend", "requested", ["librarian"], { "book.status": "lent" }).allowed).toBe(false);
  });
});

describe("canFire: the guard", () => {
  it.each([
    { event: "lend", roles: ["librarian"], detail: { guardSource: "book.status == available" } },
    { event: "reserve", roles: ["member"], detail: {} },
  ])("RT-012 refuses a false guard of $event as guard_unsatisfied", ({ event, roles, detail }) => {
    expect(fire(event, "requested", roles, { "book.status": "lent" })).toStrictEqual(refused("guard_unsatisfied", "guard", detail));
  });

  it("RT-012 a false guard is refused whatever else the actor may do", () => {
    expect(fire("lend", "requested", ["member", "librarian"], { "book.status": "lost" })).toMatchObject({ allowed: false, reason: "guard_unsatisfied" });
  });

  it("RT-012 control: the same request with a true guard is allowed", () => {
    expect(fire("reserve", "requested", ["member"], ok).allowed).toBe(true);
  });

  it.each([
    { title: "a missing value", env: {}, unresolvedPaths: ["book.status"] },
    { title: "a value of another type", env: { "book.status": 3 }, unresolvedPaths: [] },
  ])("RT-013 refuses $title as guard_unknown with the paths of evaluateGuard", ({ env, unresolvedPaths }) => {
    expect(evaluateGuard(available, env)).toStrictEqual({ value: "unknown", unresolvedPaths });
    expect(fire("lend", "requested", ["librarian"], env)).toStrictEqual(
      refused("guard_unknown", "guard", { guardSource: "book.status == available", unresolvedPaths }),
    );
    expect(fire("reserve", "requested", ["member"], env)).toStrictEqual(refused("guard_unknown", "guard", { unresolvedPaths }));
  });

  it("RT-013 refuses a value that is null, and names its path", () => {
    expect(fire("reserve", "requested", ["member"], { "book.status": null })).toStrictEqual(refused("guard_unknown", "guard", { unresolvedPaths: ["book.status"] }));
  });

  it("RT-012 the guard and the guardSource are those of the row that leaves the state, and not of another row of the event", () => {
    const guarded = (from: string, path: string): TransitionDef => ({ ...row("renew", [from], "lent", ["member"]), guard: { kind: "compare", path, op: "==", rhs: { kind: "literal", value: "true" } }, guardSource: path });
    const table: MachineTable = { ...loan, transitions: [guarded("lent", "loan.renewable"), guarded("overdue", "loan.waived")] };
    const env: GuardEnv = { "loan.renewable": true, "loan.waived": false };
    expect(fire("renew", "lent", ["member"], env, table).allowed).toBe(true);
    expect(fire("renew", "overdue", ["member"], env, table)).toStrictEqual(refused("guard_unsatisfied", "guard", { guardSource: "loan.waived" }));
    expect(fire("renew", "overdue", ["member"], { "loan.renewable": true }, table)).toStrictEqual(refused("guard_unknown", "guard", { guardSource: "loan.waived", unresolvedPaths: ["loan.waived"] }));
    expect(fire("renew", "overdue", ["member"], { "loan.waived": true }, table).allowed).toBe(true);
  });

  it("RT-013 control: with the value present and false the reason is guard_unsatisfied", () => {
    expect(fire("lend", "requested", ["librarian"], { "book.status": "lent" })).toMatchObject({ reason: "guard_unsatisfied" });
  });
});

describe("canFire: the order of the reasons", () => {
  // The request that fails all four is mended one step at a time; each step shows the next reason.
  const bad: GuardEnv = { "book.status": "lent" };
  it.each([
    { title: "event, state, role and guard all fail", event: "burn", state: "lost", roles: [], env: bad, reason: "unknown_event" },
    { title: "role, state and guard fail", event: "lend", state: "lost", roles: [], env: bad, reason: "role_forbidden" },
    { title: "state and guard fail", event: "lend", state: "lost", roles: ["librarian"], env: bad, reason: "invalid_from" },
    { title: "role and a false guard fail", event: "lend", state: "requested", roles: [], env: bad, reason: "role_forbidden" },
    { title: "role and an unknown guard fail", event: "lend", state: "requested", roles: [], env: {}, reason: "role_forbidden" },
    { title: "only a false guard fails", event: "lend", state: "requested", roles: ["librarian"], env: bad, reason: "guard_unsatisfied" },
    { title: "only an unknown guard fails", event: "lend", state: "requested", roles: ["librarian"], env: {}, reason: "guard_unknown" },
  ])("RT-014 $title: $reason", ({ event, state, roles, env, reason }) => {
    expect(fire(event, state, roles, env)).toMatchObject({ allowed: false, reason });
  });

  it("RT-014 a role that the row does not take is named before its guard, and after the state", () => {
    const table: MachineTable = { ...loan, transitions: [{ ...lend, event: "renew", from: ["overdue"] }, renewLent] };
    expect(fire("renew", "overdue", ["member"], {}, table)).toMatchObject({ reason: "role_forbidden", detail: { allowedRoles: ["librarian"] } });
    expect(fire("renew", "requested", ["member"], {}, table)).toMatchObject({ reason: "invalid_from" });
  });

  it("RT-014 control: a request that fails nothing has no reason", () => {
    expect(fire("lend", "requested", ["librarian"], ok)).not.toHaveProperty("reason");
  });

  it.each([
    { event: "burn", state: "lost", roles: ["librarian"] },
    { event: "lend", state: "lost", roles: ["librarian"] },
    { event: "lend", state: "requested", roles: [] },
    { event: "lend", state: "requested", roles: ["librarian"] },
  ])("RT-015 a refusal of $event from $state has no permit and no transition", ({ event, state, roles }) => {
    const decision = fire(event, state, roles, {});
    expect(Object.keys(decision).sort()).toStrictEqual(["allowed", "detail", "reason", "stage"]);
  });

  // The last of several from and by, a text of its own, a final state to go to, and empty texts.
  const wide: TransitionDef = { ...row("write_off", ["overdue", "lent"], "lost", ["member", "librarian"]), guard: available, guardSource: "", otherwiseForbidden: "" };
  const wideTable: MachineTable = { ...loan, transitions: [renewLent, renewOverdue, { ...wide, from: ["requested"], by: ["visitor"] }, wide] };
  const writeOff = (state: string, roles: string[], env: GuardEnv) => fire("write_off", state, roles, env, wideTable);

  it("RT-015 every reason has its own fields only, on a row that has all of them", () => {
    expect(writeOff("lent", ["visitor"], ok)).toStrictEqual(refused("role_forbidden", "role", { allowedRoles: ["member", "librarian"] }));
    expect(writeOff("lent", ["librarian"], { "book.status": "lost" })).toStrictEqual(refused("guard_unsatisfied", "guard", { guardSource: "" }));
    expect(writeOff("lent", ["librarian"], {})).toStrictEqual(refused("guard_unknown", "guard", { guardSource: "", unresolvedPaths: ["book.status"] }));
    expect(writeOff("returned", ["librarian"], ok)).toStrictEqual(refused("invalid_from", "state", { expectedFrom: ["requested", "overdue", "lent"], otherwiseForbidden: "" }));
  });

  it("RT-015 control: that row is allowed to any of its roles, from any of its states", () => {
    for (const state of ["overdue", "lent"]) {
      for (const roles of [["member"], ["visitor", "librarian"], ["librarian", "visitor"]]) expect(writeOff(state, roles, ok).allowed).toBe(true);
    }
  });

  it("RT-015 the detail names nothing of the later steps", () => {
    expect(fire("lend", "lost", ["visitor"], {})).toStrictEqual(refused("role_forbidden", "role", { allowedRoles: ["librarian"] }));
  });

  it("RT-015 control: an allowed decision has both", () => {
    const decision = fire("lend", "requested", ["librarian"]);
    expect(decision).toHaveProperty("permit");
    expect(decision).toHaveProperty("transition");
  });
});

/** Freezes the value and every object that it holds. */
const frozen = <T>(value: T): T => {
  if (typeof value === "object" && value !== null) Object.values(value).forEach(frozen);
  return Object.freeze(value);
};

describe("canFire and evaluateGuard: the arguments", () => {
  const requests = [
    { event: "lend", state: "requested", roles: ["librarian"], env: { ...ok } },
    { event: "close", state: "lent", roles: ["librarian"], env: {} },
    { event: "lend", state: "requested", roles: ["member"], env: {} },
    { event: "lend", state: "requested", roles: ["librarian"], env: {} },
  ];

  it.each(requests)("RT-003 $event from $state: unchanged, and the same result when frozen", ({ event, state, roles, env }) => {
    const table = structuredClone(loan);
    const ctx = { state, actorRoles: [...roles], env: { ...env } };
    const before = structuredClone({ table, ctx });
    const result = canFire(table, event, ctx);
    expect({ table, ctx }).toStrictEqual(before);
    expect(canFire(frozen(table), event, frozen(ctx))).toStrictEqual(result);
    expect(evaluateGuard(frozen(structuredClone(available)), ctx.env)).toStrictEqual(evaluateGuard(available, env));
    expect({ table, ctx }).toStrictEqual(before);
  });

  // `in` with unsorted candidates, under and, or and not, so that a change of any node would show.
  const nested: GuardData = {
    kind: "and",
    left: { kind: "not", operand: { kind: "compare", path: "book.status", op: "==", rhs: { kind: "literal", value: "lost" } } },
    right: {
      kind: "or",
      left: { kind: "in", path: "book.status", values: ["lost", "available", "kept"] },
      right: { kind: "not", operand: { kind: "in", path: "book.copies", values: [3, 1, 2] } },
    },
  };
  const nestedTable = (guard: GuardData): MachineTable => ({ ...loan, transitions: [{ ...lend, guard }] });
  const nestedEnv: GuardEnv = { "book.status": "available", "book.copies": 1 };
  const ctx = { state: "requested", actorRoles: ["librarian"], env: nestedEnv };

  it("RT-003 a guard with in, and, or and not: unchanged, and the same result when frozen", () => {
    const table = nestedTable(structuredClone(nested));
    const result = canFire(table, "lend", ctx);
    expect(result.allowed).toBe(true);
    expect(table).toStrictEqual(nestedTable(nested));
    expect(canFire(frozen(nestedTable(structuredClone(nested))), "lend", frozen(structuredClone(ctx)))).toStrictEqual(result);
    const guard = structuredClone(nested);
    expect(evaluateGuard(guard, nestedEnv)).toStrictEqual({ value: "true" });
    expect(guard).toStrictEqual(nested);
    expect(evaluateGuard(frozen(structuredClone(nested)), frozen({ ...nestedEnv }))).toStrictEqual({ value: "true" });
  });

  it("RT-003 lists that are out of order, and a value that is null, stay as they are", () => {
    const wide = { ...lend, from: ["requested", "lent", "overdue"], by: ["visitor", "member", "librarian"], effects: ["z", "a", "m"] };
    const table: MachineTable = { ...loan, transitions: [wide, { ...wide, from: ["reserved", "lost"] }] };
    for (const state of ["overdue", "returned"]) {
      const given = { state, actorRoles: ["z", "librarian", "a"], env: { "z.last": null, "book.status": "available", "a.first": null } };
      const before = structuredClone({ table, given });
      const result = canFire(table, "lend", given);
      expect(result.allowed).toBe(state === "overdue");
      expect(refusedRole(table, "lend", given.actorRoles)).toBeNull();
      expect({ table, given }).toStrictEqual(before);
      expect(Object.keys(given.env)).toStrictEqual(["z.last", "book.status", "a.first"]);
      expect(canFire(frozen(structuredClone(table)), "lend", frozen(structuredClone(given)))).toStrictEqual(result);
    }
  });

  it("RT-003 control: one changed value in the frozen arguments changes the result", () => {
    const table = frozen(nestedTable(structuredClone(nested)));
    expect(canFire(table, "lend", frozen(structuredClone(ctx))).allowed).toBe(true);
    expect(canFire(table, "lend", frozen({ ...ctx, env: { ...nestedEnv, "book.status": "lost" } })).allowed).toBe(false);
  });
});
