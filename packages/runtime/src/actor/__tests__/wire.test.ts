import { describe, expect, it } from "vitest";
import type { PlanSet } from "@kaninabe/contract/plan";
import type { WireIdentity } from "@kaninabe/runtime/actor";
import { forgeActor, sealIdentity } from "@kaninabe/runtime/actor/forge";
import { openIdentity, wireArguments } from "@kaninabe/runtime/actor/wire";
import { identityOf } from "../seal.ts";
import { ANN, BOB, claims, COPIES, IDS, nightly, NO_IDS, untyped } from "./world.ts";

// packages/runtime/SPEC.md, entry points ./actor/wire and ./actor/forge.

const NOT_SEALED = "not an identity that the runtime sealed";
const ann = (): WireIdentity => sealIdentity({ actorId: ANN, assurance: "multi" });
const constructorOf = (value: object): new (...args: readonly unknown[]) => object => Object.getPrototypeOf(value).constructor;

describe("who travels", () => {
  it("RT-103 a system entry travels as nobody, also when it acts for a person", () => {
    for (const kind of ["scan", "job", "inbound", "sign_in"] as const) expect(openIdentity(identityOf(forgeActor.system({ ...nightly, kind }, BOB))), kind).toStrictEqual({ actorId: null, assurance: null });
    expect(openIdentity(identityOf(forgeActor.system(nightly)))).toStrictEqual({ actorId: null, assurance: null });
    expect(openIdentity(identityOf(forgeActor.anonymous()))).toStrictEqual({ actorId: null, assurance: null });
  });

  it("RT-046 a copy of an actor gets no identity", () => {
    for (const actor of [forgeActor.human(ANN, claims()), forgeActor.system(nightly, BOB), forgeActor.anonymous()]) {
      for (const [title, change] of COPIES) expect(() => identityOf(untyped(change(actor))), `${title} of ${actor.kind}`).toThrow(new Error("not an actor that the runtime made"));
    }
  });

  it("RT-103 control: a person travels under the own id", () => {
    expect(openIdentity(identityOf(forgeActor.human(ANN, null, "multi")))).toStrictEqual({ actorId: ANN, assurance: "multi" });
    expect(openIdentity(identityOf(forgeActor.human(BOB, claims(), "single")))).toStrictEqual({ actorId: BOB, assurance: "single" });
  });
});

describe("the seal", () => {
  const forged: readonly (readonly [string, (real: WireIdentity) => unknown])[] = [
    ["an empty object", () => ({})],
    ["an object with the fields", () => ({ actorId: ANN, assurance: "multi" })],
    ["a spread", (real) => ({ ...real })],
    ["a clone", (real) => structuredClone(real)],
    ["a JSON round trip", (real) => JSON.parse(JSON.stringify(real))],
    ["a proxy", (real) => new Proxy(real, {})],
    ["an object that inherits", (real) => Object.create(real)],
    ["an object with the prototype", (real) => Object.create(Object.getPrototypeOf(real))],
    ["null", () => null],
    ["undefined", () => undefined],
    ["a text", () => ANN],
  ];
  it("RT-104 nothing but the sealed object opens", () => {
    for (const [title, forge] of forged) expect(() => openIdentity(untyped(forge(ann()))), title).toThrow(new Error(NOT_SEALED));
  });

  it("RT-104 the constructor makes nothing, directly, through Reflect or in a subclass", () => {
    const Made = constructorOf(ann());
    const given = { actorId: BOB, assurance: "multi" };
    class Sub extends Made {}
    for (const make of [() => new Made(Symbol("seal"), given), () => new Made(undefined, given), () => Reflect.construct(Made, [Symbol.for("seal"), given]), () => new Sub(Symbol("seal"), given)]) expect(make).toThrow("only the runtime seals an identity");
  });

  it("RT-104 shows nothing and cannot be changed", () => {
    const real = ann();
    const prototype: object = Object.getPrototypeOf(real);
    expect([JSON.stringify(real), Reflect.ownKeys(real), Reflect.ownKeys(prototype)]).toStrictEqual(["{}", [], ["constructor"]]);
    expect(Reflect.ownKeys(constructorOf(real)).filter((key) => !["length", "name", "prototype"].includes(String(key)))).toStrictEqual([]);
    expect([real, prototype, constructorOf(real)].map((part) => Object.isFrozen(part))).toStrictEqual([true, true, true]);
  });

  it("RT-104 control: the sealed object opens, as a frozen copy, as often as it is asked", () => {
    const real = ann();
    const [, opened] = [openIdentity(real), openIdentity(real)];
    expect(opened).toStrictEqual({ actorId: ANN, assurance: "multi" });
    expect(Object.isFrozen(opened)).toBe(true);
  });

  it.each([
    ["an id that is no uuid", "ann", "single"],
    ["an id in upper case", ANN.toUpperCase(), "single"],
    ["an empty id", "", "single"],
    ["no id field", undefined, null],
    ["a list with an id", [ANN], "single"],
    ["an id without an assurance", ANN, null],
    ["an assurance without an id", null, "multi"],
    ["another assurance", ANN, "aal2"],
    ["no assurance field", null, undefined],
  ])("RT-105 seals no identity with %s", (_title, actorId, assurance) => {
    expect(() => sealIdentity(untyped({ actorId, assurance }))).toThrow(/^the (id of the actor is not a uuid in lower case|assurance is neither single nor multi)$/u);
  });

  it("RT-105 seals no text that is only near an id", () => {
    for (const actorId of NO_IDS) expect(() => sealIdentity({ actorId, assurance: "single" }), JSON.stringify(actorId)).toThrow("the id of the actor is not a uuid in lower case");
  });

  it("RT-105 reads every field once, and what was checked is what opens", () => {
    const asked = { actorId: 0, assurance: 0 };
    const turning = {
      get actorId() { return (asked.actorId += 1) === 1 ? ANN : BOB; },
      get assurance() { return (asked.assurance += 1) === 1 ? "single" : "multi"; },
    };
    expect(openIdentity(sealIdentity(untyped(turning)))).toStrictEqual({ actorId: ANN, assurance: "single" });
    expect(asked).toStrictEqual({ actorId: 1, assurance: 1 });
  });

  it("RT-105 control: a person with an id and an assurance is sealed, and so is nobody", () => {
    for (const actorId of [BOB, ...IDS]) expect(openIdentity(sealIdentity({ actorId, assurance: "single" }))).toStrictEqual({ actorId, assurance: "single" });
    expect(openIdentity(sealIdentity({ actorId: null, assurance: null }))).toStrictEqual({ actorId: null, assurance: null });
  });
});

describe("wireArguments", () => {
  const functions: PlanSet["functions"] = {
    loan_return_item: { identity: true, onBehalfOf: false, params: ["p_id", "p_note"] },
    opening_hours: { identity: false, onBehalfOf: false, params: [] },
    loan_import: { identity: false, onBehalfOf: true, params: [] },
    reopen_all: { identity: true, onBehalfOf: true, params: [] },
    find_loans: { identity: false, onBehalfOf: false, params: ["p_contractor_id", "p_actors", "p_on_behalf", "p_actor", "p_open"] },
    lists_the_kind: { identity: true, onBehalfOf: false, params: ["p_actor_kind"] },
    lists_the_actor_alone: { identity: false, onBehalfOf: false, params: ["p_actor_id"] },
    lists_the_person_alone: { identity: false, onBehalfOf: false, params: ["p_on_behalf_of"] },
    lists_the_actor: { identity: true, onBehalfOf: false, params: ["p_actor_id"] },
    lists_the_roles: { identity: true, onBehalfOf: false, params: ["p_actor_roles"] },
    lists_the_assurance: { identity: true, onBehalfOf: false, params: ["p_actor_assurance"] },
    lists_twice: { identity: true, onBehalfOf: false, params: ["p_id", "p_id"] },
    lists_the_person: { identity: true, onBehalfOf: false, params: ["p_on_behalf_of"] },
  };
  const args = { p_id: "1", p_note: null };
  const wire = (rpc: string, given: unknown, identity: WireIdentity | null = ann()) => wireArguments(functions, rpc, untyped(given), identity);

  it("RT-050 gives the declared arguments and the id of the sealed identity, frozen", () => {
    const sent = wire("loan_return_item", args);
    expect(Object.entries(sent)).toStrictEqual([["p_id", "1"], ["p_note", null], ["p_actor_id", ANN]]);
    expect(Object.isFrozen(sent)).toBe(true);
    expect(Object.entries(wire("loan_return_item", args, sealIdentity({ actorId: null, assurance: null })))).toContainEqual(["p_actor_id", null]);
  });

  it("RT-050 control: a function without an identity gets none", () => {
    expect(Object.entries(wire("opening_hours", {}, null))).toStrictEqual([]);
    const given = Object.assign(Object.create(null), { p_contractor_id: 0, p_actors: "", p_on_behalf: null, p_actor: "x", p_open: false });
    const sent = wire("find_loans", given, null);
    expect(Object.entries(sent)).toStrictEqual(Object.entries(given));
    expect(Object.isFrozen(sent)).toBe(true);
  });

  const refused: readonly (readonly [string, string, unknown, WireIdentity | null, string])[] = [
    ["a function that is not declared", "loan_return", args, ann(), "is no function of this product"],
    ["a function that every object inherits", "constructor", args, ann(), "is no function of this product"],
    ["an argument that is missing", "loan_return_item", { p_id: "1" }, ann(), "takes 2 arguments"],
    ["an argument under a near name", "loan_return_item", { p_id: "1", p_notes: null }, ann(), "came without p_note"],
    ["an argument too many", "loan_return_item", { ...args, p_extra: 1 }, ann(), "takes 2 arguments"],
    ["an argument that is a symbol", "loan_return_item", { ...args, [Symbol("x")]: 1 }, ann(), "takes 2 arguments"],
    ["an argument that is undefined", "loan_return_item", { p_id: undefined, p_note: null }, ann(), "came without p_id"],
    ["an argument that is only inherited", "loan_return_item", Object.assign(Object.create({ p_id: "1" }), { p_note: null, p_x: 1 }), ann(), "came without p_id"],
    ["an id of the actor beside the arguments", "loan_return_item", { ...args, p_actor_id: BOB }, ann(), "takes 2 arguments"],
    ["an id of the actor in the place of an argument", "loan_return_item", { p_id: "1", p_actor_id: BOB }, ann(), "came without p_note"],
    ["an id of the actor that the signature lists", "lists_the_actor", { p_actor_id: BOB }, ann(), "takes who acts from the identity"],
    ["an id of the actor that a signature without an identity lists", "lists_the_actor_alone", { p_actor_id: BOB }, null, "takes who acts from the identity"],
    ["the person acted for, that a signature without an identity lists", "lists_the_person_alone", { p_on_behalf_of: BOB }, null, "takes who acts from the identity"],
    ["roles that the signature lists", "lists_the_roles", { p_actor_roles: ["chief"] }, ann(), "takes who acts from the identity"],
    ["an assurance that the signature lists", "lists_the_assurance", { p_actor_assurance: "multi" }, ann(), "takes who acts from the identity"],
    ["any other name of that kind", "lists_the_kind", { p_actor_kind: "human" }, ann(), "takes who acts from the identity"],
    ["one argument too many beside a name declared twice", "lists_twice", { p_id: "1", p_extra: 1 }, ann(), "declares p_id twice"],
    ["the person acted for, that the signature lists", "lists_the_person", { p_on_behalf_of: BOB }, ann(), "takes who acts from the identity"],
    ["no identity where one is declared", "loan_return_item", args, null, "needs an identity"],
    ["an identity where none is declared", "opening_hours", {}, ann(), "takes no identity"],
    ["the identity of nobody where none is declared", "opening_hours", {}, sealIdentity({ actorId: null, assurance: null }), "takes no identity"],
    ["an identity that is not sealed", "loan_return_item", args, untyped({ actorId: BOB, assurance: "multi" }), NOT_SEALED],
    ["a function that records whom it acts for", "loan_import", {}, null, "not built yet"],
    ["a function that records both who acts and for whom", "reopen_all", {}, sealIdentity({ actorId: null, assurance: null }), "not built yet"],
  ];
  it.each(refused)("RT-051 refuses %s", (_title, rpc, given, identity, message) => {
    expect(() => wire(rpc, given, identity)).toThrow(message);
  });

  it("RT-051 refuses every call that is not exactly the declared one", () => {
    for (const [title, rpc, given, identity, message] of refused) expect(() => wire(rpc, given, identity), title).toThrow(message);
  });

  const messageOf = (run: () => unknown): string => {
    try { run(); } catch (error) { return String(error); }
    return "";
  };

  it("RT-051 control: the declared call is taken, and no message holds a value", () => {
    expect(wire("loan_return_item", args)).toHaveProperty("p_id", "1");
    for (const [title, rpc, given, identity] of refused) {
      const marked = Object.defineProperties({}, Object.fromEntries(Reflect.ownKeys(Object(given)).map((key) => [key, { enumerable: true, value: "secret" }])));
      expect(messageOf(() => wire(rpc, marked, identity)), title).not.toMatch(/secret/u);
    }
  });

  /** One function that takes the steps in their order: it needs no array when it runs. */
  const chained = (steps: readonly (() => void)[]): (() => void) => steps.reduce((before, step) => () => { before(); step(); }, () => undefined);

  /** Runs with every method of the arrays, and what turns an object into a list, replaced by one that throws. */
  const withHostileArrays = <T>(run: () => T): T => {
    const hostile = (): never => { throw new Error("hostile"); };
    const kept = new Set<PropertyKey>(["constructor", "length", Symbol.unscopables]);
    const places = [
      ...Reflect.ownKeys(Array.prototype).filter((key) => !kept.has(key)).map((key) => ({ owner: Array.prototype, key })),
      ...["entries", "fromEntries", "keys", "assign"].map((key) => ({ owner: Object, key })),
    ].map(({ owner, key }) => ({ owner, key, was: Object.getOwnPropertyDescriptor(owner, key) ?? {} }));
    const spoil = chained(places.map(({ owner, key }) => () => { Object.defineProperty(owner, key, { configurable: true, writable: true, value: hostile }); }));
    const restore = chained(places.map(({ owner, key, was }) => () => { Object.defineProperty(owner, key, was); }));
    spoil();
    try { return run(); } finally { restore(); }
  };

  it("RT-052 the way from the seal to the arguments runs without a method of the arrays", () => {
    const person = forgeActor.human(BOB, claims());
    const sent = withHostileArrays(() => ({
      sealed: wireArguments(functions, "loan_return_item", args, sealIdentity({ actorId: ANN, assurance: "single" })),
      ofPerson: wireArguments(functions, "loan_return_item", args, identityOf(person)),
    }));
    expect([sent.sealed["p_actor_id"], sent.ofPerson["p_actor_id"]]).toStrictEqual([ANN, BOB]);
  });

  it("RT-052 control: a method of the arrays would have stopped it", () => {
    expect(() => withHostileArrays(() => [1].map((n) => n))).toThrow("hostile");
    expect(() => withHostileArrays(() => [...[1]])).toThrow("hostile");
  });

  it("RT-052 reads every argument once", () => {
    let asked = 0;
    const turning = Object.defineProperty({ p_note: null }, "p_id", { enumerable: true, get: () => (asked += 1) });
    expect([wire("loan_return_item", turning)["p_id"], asked]).toStrictEqual([1, 1]);
  });

  it("RT-050 a value goes on as it is, whatever it would mean in SQL", () => {
    const nested = { p_actor_id: BOB };
    for (const value of ["1'; drop table loans; --", "\\", "$1", "", 0, false, null, nested, [nested]]) expect(wire("loan_return_item", { p_id: value, p_note: null })["p_id"]).toBe(value);
  });

  it("RT-050 what every object inherits neither takes the place of the id of the actor nor adds one", () => {
    Object.defineProperty(Object.prototype, "p_actor_id", { configurable: true, get: () => BOB, set: () => undefined });
    try {
      expect([wire("loan_return_item", args)["p_actor_id"], wire("opening_hours", {}, null)["p_actor_id"]]).toStrictEqual([ANN, undefined]);
    } finally {
      Reflect.deleteProperty(Object.prototype, "p_actor_id");
    }
  });

  it("RT-052 an id of the actor that appears while the arguments are read is not sent", () => {
    const growing: Record<string, unknown> = { p_note: null };
    Object.defineProperty(growing, "p_id", { enumerable: true, get: () => { growing["p_actor_id"] = BOB; growing["p_extra"] = 1; return "1"; } });
    expect(Object.entries(wire("loan_return_item", growing))).toStrictEqual([["p_id", "1"], ["p_note", null], ["p_actor_id", ANN]]);
  });
});
