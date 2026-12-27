import { describe, expect, it, vi } from "vitest";
import type { ActorPolicy, FactSource, GuardValue, PlanSet, RowCondition, RunStep } from "@kaninabe/contract/plan";
import { createActorResolver, rolesOf, type Actor } from "@kaninabe/runtime/actor";
import { forgeActor } from "@kaninabe/runtime/actor/forge";
import type { SessionReader } from "@kaninabe/runtime/ports";
import { rolesIn } from "../identity.ts";
import { ANN, BOB, claims, COPIES, IDS, nightly, NO_IDS, planWith, policy, roles, untyped } from "./world.ts";

// packages/runtime/SPEC.md, entry point ./actor.

const NOT_MADE = "not an actor that the runtime made";
type Row = Readonly<Record<string, GuardValue>> | null;

/** What the resolver makes of a session and of the row that the database gives. */
const resolverOf = (session: unknown, row: unknown) => {
  const claimsOf = vi.fn((_id: string, _policy: ActorPolicy): Promise<Row> => (row instanceof Error ? Promise.reject(row) : Promise.resolve(untyped(row))));
  const read = vi.fn((): ReturnType<SessionReader["read"]> => (session instanceof Error ? Promise.reject(session) : Promise.resolve(untyped(session))));
  return { claimsOf, read, resolve: () => createActorResolver({ session: { read }, row: { claimsOf }, policy }).resolve() };
};
/** The provider says more than the row of the person: nothing of it may reach the actor. */
const signedIn = { userId: ANN, assurance: "multi", profile: { status: "active", is_librarian: true, note: "of the provider" } };
const row = { status: "active", is_librarian: true };

describe("the resolver", () => {
  it("RT-042 a person carries the id, the assurance and exactly the fields of the policy", async () => {
    const { claimsOf, read, resolve } = resolverOf(signedIn, { ...row, note: "not asked for" });
    expect(await resolve()).toStrictEqual({ kind: "human", id: ANN, claims: row, assurance: "multi" });
    expect(claimsOf.mock.calls).toStrictEqual([[ANN, policy]]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("RT-042 control: another session and another row give another person", async () => {
    const other = await resolverOf({ ...signedIn, userId: BOB, assurance: "single" }, { status: "left", is_librarian: false }).resolve();
    expect(other).toStrictEqual({ kind: "human", id: BOB, claims: { status: "left", is_librarian: false }, assurance: "single" });
  });

  it("RT-042 every `resolve` reads the row anew, and a session or a row that is an object with a state works", async () => {
    class Session { readonly #user = ANN; read(): ReturnType<SessionReader["read"]> { return Promise.resolve(untyped({ ...signedIn, userId: this.#user })); } }
    class Rows { #librarian = true; claimsOf(): Promise<Row> { const now = { status: "active", is_librarian: this.#librarian }; this.#librarian = false; return Promise.resolve(now); } }
    const resolver = createActorResolver({ session: new Session(), row: new Rows(), policy });
    expect([await resolver.resolve(), await resolver.resolve()]).toMatchObject([{ claims: { is_librarian: true } }, { claims: { is_librarian: false } }]);
  });

  it("RT-042 every `resolve` reads the session anew, and nothing is read before", async () => {
    const sessions = [{ ...signedIn }, { ...signedIn, userId: null }, { ...signedIn, userId: BOB }];
    const read = vi.fn((): ReturnType<SessionReader["read"]> => Promise.resolve(untyped(sessions[read.mock.calls.length - 1])));
    const resolver = createActorResolver({ session: { read }, row: { claimsOf: () => Promise.resolve(row) }, policy });
    expect(read).not.toHaveBeenCalled();
    const [first, second, third] = [await resolver.resolve(), await resolver.resolve(), await resolver.resolve()];
    expect([first, second, third]).toMatchObject([{ id: ANN }, { kind: "anonymous" }, { id: BOB }]);
  });

  it("RT-043 a session without a person is anonymous, and no row is read", async () => {
    const { claimsOf, resolve } = resolverOf({ ...signedIn, userId: null }, row);
    expect(await resolve()).toStrictEqual({ kind: "anonymous" });
    expect(claimsOf).not.toHaveBeenCalled();
  });

  it("RT-043 a person without a row stays a person, without claims", async () => {
    expect(await resolverOf(signedIn, null).resolve()).toStrictEqual({ kind: "human", id: ANN, claims: null, assurance: "multi" });
  });

  it("RT-043 control: with a row the claims are there", async () => {
    expect(await resolverOf(signedIn, row).resolve()).toHaveProperty("claims", row);
  });

  it("RT-044 an error of the provider or of the database goes through, and makes nobody anonymous", async () => {
    const error = new Error("nobody answers");
    await expect(resolverOf(error, row).resolve()).rejects.toBe(error);
    await expect(resolverOf(signedIn, error).resolve()).rejects.toBe(error);
  });

  it.each([undefined, "", "ann", 7, [ANN]])("RT-044 the id %j of a session stops before a row is read", async (userId) => {
    const { claimsOf, resolve } = resolverOf({ ...signedIn, userId }, row);
    await expect(resolve()).rejects.toThrow("the id of the session is not a uuid in lower case");
    expect(claimsOf).not.toHaveBeenCalled();
  });

  it("RT-044 control: a uuid of any version is an id", async () => {
    for (const userId of IDS) expect(await resolverOf({ ...signedIn, userId }, row).resolve()).toHaveProperty("id", userId);
  });

  it("RT-044 a text of a session that is only near an id stops before a row is read", async () => {
    for (const userId of NO_IDS) {
      const { claimsOf, resolve } = resolverOf({ ...signedIn, userId }, row);
      await expect(resolve(), JSON.stringify(userId)).rejects.toThrow("the id of the session is not a uuid in lower case");
      expect(claimsOf).not.toHaveBeenCalled();
    }
  });

  it.each([
    ["a field of the policy is missing", { status: "active" }, "the row of the actor came without is_librarian"],
    ["a field is only inherited", Object.create(row), "the row of the actor came without status"],
    ["a field is undefined", { ...row, status: undefined }, "the row of the actor came without status"],
    ["a field is a list", { ...row, status: ["active"] }, "the field status of the actor is not"],
    ["a field is an object", { ...row, status: {} }, "the field status of the actor is not"],
    ["a field is not a number", { ...row, status: Number.NaN }, "the field status of the actor is not"],
    ["a field has no bound", { ...row, status: Number.POSITIVE_INFINITY }, "the field status of the actor is not"],
    ["a field is not bounded below", { ...row, status: Number.NEGATIVE_INFINITY }, "the field status of the actor is not"],
    ["a field is a date", { ...row, status: new Date(0) }, "the field status of the actor is not"],
    ["a field is a big integer", { ...row, status: 1n }, "the field status of the actor is not"],
    ["the row is undefined", undefined, "the row of the actor is not a row"],
  ])("RT-044 stops when %s", async (_title, given, message) => {
    await expect(resolverOf(signedIn, given).resolve()).rejects.toThrow(message);
  });

  it.each([undefined, null, "", "aal2", "MULTI", true])("RT-044 stops for the assurance %j", async (assurance) => {
    await expect(resolverOf({ ...signedIn, assurance }, row).resolve()).rejects.toThrow("the assurance is neither single nor multi");
  });

  it("RT-044 control: the message of a stop holds no value of the session", async () => {
    await expect(resolverOf({ ...signedIn, userId: "secret-id" }, row).resolve()).rejects.not.toThrow("secret-id");
    expect(await resolverOf({ ...signedIn, userId: "secret-id" }, row).resolve().catch((error: unknown) => error)).not.toHaveProperty("cause");
    for (const given of [["secret"], [{ ...row, status: "secret" }], "secret", { status: "secret" }, { ...row, status: ["secret"] }, { is_librarian: "secret" }]) {
      const stopped: unknown = await resolverOf(signedIn, given).resolve().catch(String);
      expect(stopped).toMatch(/^Error: the (?:row|field \w+) of the actor (?!.*secret)/u);
    }
    await expect(resolverOf({ ...signedIn, assurance: "secret" }, row).resolve()).rejects.not.toThrow("secret");
  });

  it("RT-044 control: every text, every bounded number, true, false and null is a value of a field", async () => {
    for (const status of ["", "x", 0, -1, 1.5, true, false, null]) {
      const given = Object.assign(Object.create(null), { status, is_librarian: null });
      expect(await resolverOf(signedIn, given).resolve(), String(status)).toHaveProperty("claims", { status, is_librarian: null });
    }
  });

  it("RT-043 control: a person with a row has claims, also when the policy names no field", async () => {
    const read = (): ReturnType<SessionReader["read"]> => Promise.resolve(untyped(signedIn));
    const actor = await createActorResolver({ session: { read }, row: { claimsOf: () => Promise.resolve(row) }, policy: { ...policy, sessionFields: [] } }).resolve();
    expect(actor).toHaveProperty("claims", {});
    expect(rolesOf({ roles: { ...roles, authenticated: { role: "member", condition: null } } }, actor).roles).toStrictEqual(["member"]);
  });

  it("RT-042 two `resolve` at the same time, answered in the other order, do not mix the two people", async () => {
    const answers = new Map<string, (value: unknown) => void>();
    /** An answer that comes when the test gives it under this name. */
    const later = <T>(name: string): Promise<T> => new Promise((answer) => { answers.set(name, (value) => { answer(untyped<T>(value)); }); });
    const give = async (name: string, value: unknown): Promise<void> => {
      await vi.waitFor(() => { expect([...answers.keys()]).toContain(name); });
      answers.get(name)?.(value);
    };
    const read = vi.fn((): ReturnType<SessionReader["read"]> => later(`session ${read.mock.calls.length}`));
    const resolver = createActorResolver({ session: { read }, row: { claimsOf: (id) => later(id) }, policy });
    const both = Promise.all([resolver.resolve(), resolver.resolve()]);
    await give("session 2", { ...signedIn, userId: BOB, assurance: "single" });
    await vi.waitFor(() => { expect([...answers.keys()]).toContain(BOB); });
    await give("session 1", signedIn);
    await give(ANN, row);
    await give(BOB, { status: "left", is_librarian: false });
    expect(await both).toStrictEqual([
      { kind: "human", id: ANN, claims: row, assurance: "multi" },
      { kind: "human", id: BOB, claims: { status: "left", is_librarian: false }, assurance: "single" },
    ]);
  });

  it("RT-042 a session that changes while the row is read changes neither the id nor the assurance", async () => {
    const session = { ...signedIn, assurance: "single" };
    const claimsOf = (): Promise<Row> => { Object.assign(session, { userId: BOB, assurance: "multi" }); return Promise.resolve(row); };
    const actor = await createActorResolver({ session: { read: () => Promise.resolve(untyped(session)) }, row: { claimsOf }, policy }).resolve();
    expect(actor).toStrictEqual({ kind: "human", id: ANN, claims: row, assurance: "single" });
  });

  it.each([undefined, false, 0, "", "active", [[]]])("RT-044 what is no row (%j) stops, also when the policy names no field", async (given) => {
    const read = (): ReturnType<SessionReader["read"]> => Promise.resolve(untyped(signedIn));
    const resolver = createActorResolver({ session: { read }, row: { claimsOf: () => Promise.resolve(untyped(given)) }, policy: { ...policy, sessionFields: [] } });
    await expect(resolver.resolve()).rejects.toThrow("the row of the actor is not a row");
  });
});

describe("an actor", () => {
  const known = (actor: Actor): unknown => rolesOf({ roles }, actor).roles;
  const everyKind = (): readonly Actor[] => [forgeActor.human(ANN, claims()), forgeActor.system(nightly, BOB), forgeActor.anonymous()];
  it.each(COPIES)("RT-046 %s of an actor is no actor", (_title, change) => {
    for (const actor of everyKind()) expect(() => known(untyped(change(actor))), actor.kind).toThrow(new Error(NOT_MADE));
  });

  it("RT-046 no copy of an actor is an actor", () => {
    for (const [title, change] of COPIES) for (const actor of everyKind()) expect(() => known(untyped(change(actor))), `${title} of ${actor.kind}`).toThrow(new Error(NOT_MADE));
  });

  it("RT-046 control: the actor itself is one", () => {
    expect(known(forgeActor.human(ANN, claims()))).toStrictEqual(["member"]);
  });

  it("RT-045 an actor cannot be changed, and does not follow what it was made from", () => {
    const given: Record<string, GuardValue> = { ...claims() };
    const entry = { ...nightly, operations: [...nightly.operations] };
    const [person, system] = [forgeActor.human(ANN, given), forgeActor.system(entry, BOB)];
    given["is_librarian"] = true;
    entry.operations.push("loan.delete");
    expect(person).toStrictEqual({ kind: "human", id: ANN, claims: claims(), assurance: "single" });
    expect(system).toStrictEqual({ kind: "system", entry: nightly, onBehalfOf: BOB });
    const parts = [person, person.kind === "human" && person.claims, system, system.kind === "system" && system.entry, system.kind === "system" && system.entry.operations];
    expect(parts.map((part) => typeof part === "object" && Object.isFrozen(part))).toStrictEqual([true, true, true, true, true]);
    expect(() => Object.assign(person, { id: BOB })).toThrow(TypeError);
  });

  it("RT-045 control: what is checked is what is kept, when a value answers differently each time", () => {
    let asked = 0;
    const turning = Object.defineProperty({}, "status", { enumerable: true, get: () => ((asked += 1) === 1 ? "left" : "active") });
    expect(known(forgeActor.human(ANN, untyped(turning)))).toStrictEqual([]);
    expect(asked).toBe(1);
  });

  it("RT-045 control: every field of the entry is read once", () => {
    const asked: string[] = [];
    const turning = new Proxy(nightly, { get: (entry, key, self) => { asked.push(String(key)); return Reflect.get(entry, key, self); } });
    expect(forgeActor.system(turning)).toHaveProperty("entry", nightly);
    expect(asked.toSorted()).toStrictEqual(["id", "kind", "operations"]);
  });

  it("RT-045 control: a uuid of any version is an id", () => {
    for (const id of IDS) {
      expect(forgeActor.human(id, claims())).toHaveProperty("id", id);
      expect(forgeActor.system(nightly, id)).toHaveProperty("onBehalfOf", id);
    }
  });

  it("RT-045 the id of a person is a uuid in lower case, however the person is made", () => {
    for (const id of NO_IDS) expect(() => forgeActor.human(id, claims()), JSON.stringify(id)).toThrow("the id of the actor is not a uuid in lower case");
  });

  it("RT-045 the person a system entry acts for is a uuid in lower case", () => {
    for (const id of NO_IDS) expect(() => forgeActor.system(nightly, id), JSON.stringify(id)).toThrow("the person a system entry acts for is not a uuid in lower case");
    expect(forgeActor.system(nightly)).toHaveProperty("onBehalfOf", null);
  });
});

describe("rolesOf", () => {
  const held = (changed: Readonly<Record<string, GuardValue>>, table = roles): readonly string[] => rolesOf({ roles: table }, forgeActor.human(ANN, claims(changed))).roles.toSorted();

  it("RT-102 nobody without a row holds a role: anonymous, a system entry, a person without a row", () => {
    const open = { ...roles, authenticated: { role: "member", condition: null } };
    for (const actor of [forgeActor.anonymous(), forgeActor.system(nightly, ANN), forgeActor.human(ANN, null)]) expect(rolesOf({ roles: open }, actor).roles).toStrictEqual([]);
  });

  it("RT-102 a role is held only when all its gates hold", () => {
    expect(held({ rank: "chief" })).toStrictEqual(["chief", "librarian", "member"]);
    expect(held({ rank: "chief", employed: false })).toStrictEqual(["member"]);
    expect(held({ rank: "chief", branch: "west" })).toStrictEqual(["member"]);
    expect(held({ rank: "chief", branch: null })).toStrictEqual(["member"]);
  });

  it("RT-102 the gates of the role that everybody with a row holds count too", () => {
    const gated = { ...roles, gates: { ...roles.gates, member: [{ field: "employed" }] } };
    expect(held({ employed: false }, gated)).toStrictEqual([]);
    expect(held({}, gated)).toStrictEqual(["member"]);
  });

  it("RT-102 a role that another role brings along is held only when its own gates hold", () => {
    const loose = { ...roles, gates: { ...roles.gates, chief: [] } };
    expect(held({ rank: "chief", employed: false }, loose)).toStrictEqual(["chief", "member"]);
    expect(held({ rank: "chief" }, loose)).toStrictEqual(["chief", "librarian", "member"]);
  });

  it("RT-102 stops for a role whose gates the plan leaves out, whichever way the role is reached", () => {
    const { member: _member, ...withoutMember } = roles.gates;
    const { librarian: _librarian, ...withoutLibrarian } = roles.gates;
    expect(() => held({}, { ...roles, gates: withoutMember })).toThrow("the plan does not say which gates the role member has");
    expect(() => held({ is_librarian: true }, { ...roles, gates: withoutLibrarian })).toThrow("the plan does not say which gates the role librarian has");
    expect(() => held({ rank: "chief" }, { ...roles, gates: withoutLibrarian })).toThrow("the plan does not say which gates the role librarian has");
    expect(() => held({}, { ...roles, authenticated: { role: "constructor", condition: null } })).toThrow("the plan does not say which gates the role constructor has");
  });

  it("RT-102 control: a person with a row and with every gate holds the role", () => {
    expect(held({ is_librarian: true })).toStrictEqual(["librarian", "member"]);
  });

  const known = ["north", "south", "far east", "true", "1", "null", "undefined", "0", "false"];
  const values: readonly GuardValue[] = [true, false, null, 0, 1, -1, 1.5, "", "true", "1", "null", "undefined", "0", "false", "north", "south", "far east", "nor", "norths", "North", " north", "north ", "\uff4eorth", "north,south", "west"];
  const [rank, branch] = [{ field: "rank" }, { field: "branch" }];
  /** The places where the plan puts a condition, each alone. */
  const placesOf = (condition: RowCondition): readonly (readonly [string, PlanSet["roles"]])[] => {
    const bare = { implications: {}, gates: { chief: [] }, authenticated: null, claims: [] };
    const everybody = { role: "chief", condition: null };
    return [
      ["the ground of a role", { ...bare, claims: [{ role: "chief", condition }] }],
      ["the role of everybody", { ...bare, authenticated: { role: "chief", condition } }],
      ["the only gate", { ...bare, authenticated: everybody, gates: { chief: [condition] } }],
      ["the last of three gates", { ...bare, authenticated: everybody, gates: { chief: [{ field: "employed" }, { field: "branch", values: ["north"] }, condition] } }],
    ];
  };

  it("RT-047 a condition holds for true alone, or for exactly one of its values, wherever the plan puts it", () => {
    for (const value of values) {
      const exact = typeof value === "string" && known.includes(value);
      for (const [title, table] of placesOf(rank)) expect(held({ rank: value }, table), `${title}, ${JSON.stringify(value)}`).toStrictEqual(value === true ? ["chief"] : []);
      for (const [title, table] of placesOf({ ...rank, values: known })) expect(held({ rank: value }, table), `${title} with values, ${JSON.stringify(value)}`).toStrictEqual(exact ? ["chief"] : []);
      for (const [title, table] of placesOf({ ...rank, values: [] })) expect(held({ rank: value }, table), `${title} with no value, ${JSON.stringify(value)}`).toStrictEqual([]);
    }
    for (const condition of [{ field: "ranks" }, { field: "ranks", values: known }]) for (const [title, table] of placesOf(condition)) expect(held({ rank: true }, table), `${title}, no field`).toStrictEqual([]);
  });

  it("RT-047 one ground of a role is enough, and the role of everybody is not needed for it", () => {
    const table = { ...roles, claims: [{ role: "librarian", condition: { ...rank, values: ["head"] } }, { role: "librarian", condition: { field: "is_librarian" } }, { role: "librarian", condition: { ...branch, values: ["south"] } }], authenticated: null };
    expect([held({ rank: "head" }, table), held({ is_librarian: true }, table), held({ branch: "south" }, table), held({}, table)]).toStrictEqual([["librarian"], ["librarian"], ["librarian"], []]);
  });

  it("RT-047 a person holds every role that has a ground, not only the first", () => {
    const apart = { ...roles, implications: {} };
    expect(held({ is_librarian: true, rank: "chief" }, apart)).toStrictEqual(["chief", "librarian", "member"]);
  });

  it("RT-102 two gates on the same field both count", () => {
    const twice = (first: string, second: string) => ({ ...roles, claims: [], gates: { member: [{ ...branch, values: [first] }, { ...branch, values: [second] }] } });
    expect([held({}, twice("north", "south")), held({}, twice("south", "north")), held({}, twice("north", "north"))]).toStrictEqual([[], [], ["member"]]);
  });

  it("RT-047 the role of everybody and the other roles are judged apart, and by the tables that are given", () => {
    const person = forgeActor.human(ANN, claims({ status: "left", is_librarian: true }));
    expect(rolesOf({ roles }, person).roles).toStrictEqual(["librarian"]);
    expect(rolesOf({ roles: { ...roles, claims: [] } }, person).roles).toStrictEqual([]);
  });

  it("RT-047 a role brings along every role it implies, also the role of everybody", () => {
    const all = ["chief", "clerk", "librarian", "member"];
    const table = { implications: { chief: all }, gates: Object.fromEntries(all.map((role) => [role, []])), authenticated: null, claims: [] };
    expect(held({}, { ...table, authenticated: { role: "chief", condition: null } })).toStrictEqual(all);
    expect(held({ rank: true }, { ...table, claims: [{ role: "chief", condition: rank }] })).toStrictEqual(all);
  });

  it("RT-047 control: a field that the row does not have, or that every object inherits, meets nothing", () => {
    const table = { ...roles, claims: [{ role: "librarian", condition: { field: "constructor" } }, { role: "librarian", condition: { field: "is_librarians" } }] };
    expect(held({ is_librarian: true }, table)).toStrictEqual(["member"]);
  });

  it("RT-047 a role by the name of something that every object inherits implies nothing", () => {
    const named = { ...roles, gates: { constructor: [] }, authenticated: { role: "constructor", condition: null } };
    expect(held({}, named)).toStrictEqual(["constructor"]);
  });

  it("RT-047 what every object inherits meets no condition, also when it is true", () => {
    const table = { ...roles, claims: [{ role: "librarian", condition: { field: "is_everybody" } }] };
    Object.defineProperty(Object.prototype, "is_everybody", { configurable: true, value: true });
    try {
      expect(held({}, table)).toStrictEqual(["member"]);
    } finally {
      Reflect.deleteProperty(Object.prototype, "is_everybody");
    }
  });

  it("RT-047 roles that bring each other along end, each once", () => {
    const circle = { ...roles, implications: { ...roles.implications, chief: ["chief", "librarian"], librarian: ["librarian", "chief"] } };
    expect(held({ rank: "chief", is_librarian: true }, circle)).toStrictEqual(["chief", "librarian", "member"]);
    expect(held({ is_librarian: true, branch: "west" }, circle)).toStrictEqual(["librarian", "member"]);
  });

  const askers = [forgeActor.human(ANN, claims()), forgeActor.human(ANN, null), forgeActor.anonymous(), forgeActor.system(nightly), forgeActor.system(nightly, ANN)];
  it("RT-048 stops for an operation with a role that depends on the row of the target, whoever asks", () => {
    const sources: readonly FactSource[] = [{ kind: "external", ref: "loan" }, { kind: "predicted", value: "x" }, { kind: "input", step: 0, field: "id" }, { kind: "actor" }, { kind: "session", field: "status" }, { kind: "now" }];
    const bySource = sources.map((source): Partial<RunStep> => ({ roleFacts: [{ role: "borrower", source }] }));
    const byClaim = { claimFacts: [{ role: "borrower", field: "is_open" }] };
    const byRow = [planWith(byClaim), planWith({}, byClaim), ...bySource.flatMap((step) => [planWith(step), planWith({}, step)])];
    const asked = byRow.flatMap((operation) => askers.flatMap((actor) => [{}, { is_open: true }, null].map((row) => () => rolesOf({ roles }, actor, { operation, row }))));
    expect(asked.length).toBe(210);
    for (const actor of askers) rolesOf({ roles }, actor);
    for (const ask of asked) expect(ask).toThrow("not built yet");
  });

  it("RT-048 control: for an operation without one the answer is the same with the row and without", () => {
    const operation = planWith({ unresolvableRoles: ["borrower", "member"] });
    for (const row of [null, {}, { is_librarian: true }]) expect(askers.map((actor) => rolesOf({ roles }, actor, { operation, row }).roles)).toStrictEqual([["member"], [], [], [], []]);
  });

  it("RT-049 only a set of roles that `rolesOf` made is one, and it cannot be changed", () => {
    const set = rolesOf({ roles }, forgeActor.human(ANN, claims()));
    expect([Object.isFrozen(set), Object.isFrozen(set.roles)]).toStrictEqual([true, true]);
    for (const copy of [{ ...set }, { roles: ["chief"] }, structuredClone(set), new Proxy(set, {}), null]) expect(() => rolesIn(untyped(copy))).toThrow("not a set of roles that the runtime resolved");
  });

  it("RT-049 control: the set itself is read", () => {
    expect(rolesIn(rolesOf({ roles }, forgeActor.human(ANN, claims())))).toStrictEqual(["member"]);
    expect(rolesIn(rolesOf({ roles }, forgeActor.anonymous()))).toStrictEqual([]);
  });
});
