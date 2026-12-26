import { describe, expect, it } from "vitest";
import * as testData from "@kaninabe/contract/test-data";
import { admitRequest, admitTransition, admitWorld, WorldError } from "@kaninabe/contract/test-data";
import type { OperationRequest, TableShape, World } from "@kaninabe/contract/test-data";
import { desk, giveBack, id, shape, shapeWith } from "./library-desk.ts";

// D-03a, arch/v3/interfaces.md 4.2 `./test-data`: what a request must satisfy (CT-143, CT-144), and the exported values (CT-125).

const refusal = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    if (error instanceof WorldError) return error.message;
    throw error;
  }
  return "admitted";
};

describe("CT-143 a request", () => {
  const admitAnything = (given: object | string | null | undefined): unknown => Reflect.apply(admitRequest, undefined, [given]);

  it("CT-143 comes out as a frozen copy of what was handed in, which is not read again", () => {
    const given = structuredClone(giveBack);
    const request = admitRequest(given);
    Object.assign(given.expected, { state: "returned" });
    expect(request).toStrictEqual(giveBack);
    expect([request, request.input, request.expected].filter((one) => !Object.isFrozen(one))).toStrictEqual([]);
  });

  it("CT-143 comes out as itself the second time", () => {
    const request = admitRequest(giveBack);
    expect(admitRequest(request)).toBe(request);
    expect(admitRequest({ ...request })).not.toBe(request);
    expect(admitRequest(Object.freeze({ ...request })).input).not.toBe(request.input);
  });

  const inItself: Record<string, unknown> = { ...giveBack };
  inItself["input"] = inItself;

  it.each<readonly [string, object | string | null | undefined]>([
    ["a request in itself", inItself],
    ["undefined", undefined],
    ["null", null],
    ["a text", "loan.return_item"],
    ["a getter", { ...giveBack, get actor() { return "librarian"; } }],
    ["one member more", { ...giveBack, resend: "fresh" }],
    ["an operation that is null", { ...giveBack, operation: null }],
    ["an actor that is null", { ...giveBack, actor: null }],
    ["a target in a list", { ...giveBack, target: ["open"] }],
    ["an input that is a list", { ...giveBack, input: [] }],
    ["an input that is null", { ...giveBack, input: null }],
    ["a list in the input", { ...giveBack, input: { tags: ["a"] } }],
    ["minus zero in the input", { ...giveBack, input: { renewals: -0 } }],
    ["not a number in the input", { ...giveBack, input: { renewals: Number.NaN } }],
    ["infinity in the input", { ...giveBack, input: { renewals: Number.POSITIVE_INFINITY } }],
    ["a member of the input that is there and undefined", { ...giveBack, input: { note: undefined } }],
    ["a symbol", { ...giveBack, [Symbol("x")]: 1 }],
    ["an input of a class", { ...giveBack, input: new (class { readonly note = "x"; })() }],
    ["an expected number", { ...giveBack, expected: { state: 1 } }],
    ["an expected truth value", { ...giveBack, expected: { state: true } }],
    ...Object.keys(giveBack).map((name): readonly [string, object] => [`no ${name}`, Object.fromEntries(Object.entries(giveBack).filter(([key]) => key !== name))]),
  ])("CT-143 refuses %s", (_title, given) => {
    expect(refusal(() => admitAnything(given))).not.toBe("admitted");
  });

  it("CT-143 control: scalars in the input, and a text or null in what is expected, get in", () => {
    const asked: OperationRequest = { ...giveBack, target: null, input: { label: "Atlas", renewals: 0, lost: false, fee: null }, expected: { state: "on_loan", seen: null } };
    expect(admitRequest(asked)).toStrictEqual(asked);
    expect(admitRequest(Object.assign(Object.create(null), giveBack))).toStrictEqual(giveBack);
  });
});

describe("CT-144 a request for a change of state", () => {
  const world = admitWorld(desk, shape);
  const ask = (change: Partial<OperationRequest> = {}, at: { readonly world?: World; readonly table?: string; readonly stateColumn?: string; readonly spec?: string } = {}) =>
    admitTransition({ world: at.world ?? world, shape: { ...shape, spec: at.spec ?? shape.spec }, table: at.table ?? "loans", stateColumn: at.stateColumn ?? "state" }, admitRequest({ ...giveBack, ...change }));

  it("CT-144 gives the id and the row of the target, the state that the person saw, and the actor, all of the admitted world", () => {
    const { target, expected, actor } = ask({ target: "done" });
    expect({ target, expected, actor }).toStrictEqual({ target: { id: id(2), row: desk.rows[1] }, expected: "on_loan", actor: desk.actors[0] });
    expect([target.row, actor]).toStrictEqual([world.rows[1], world.actors[0]]);
    expect([target.row === world.rows[1], actor === world.actors[0]]).toStrictEqual([true, true]);
  });

  it("CT-144 reads the states of the column of that table, and not of a column of the same name", () => {
    const seats: TableShape = { table: "seats", aggregate: "seat", columns: [["id", { kind: "uuid", nullable: false }], ["state", { kind: "text", nullable: false, values: ["free"] }]], uniques: [] };
    const by = { ...shape, tables: [...shape.tables, seats] };
    const askFor = (state: string): string => refusal(() => admitTransition({ world: admitWorld(desk, by), shape: by, table: "seats", stateColumn: "state" }, admitRequest({ ...giveBack, target: id(99), expected: { state } })));
    expect(askFor("free")).toBe("admitted");
    expect(askFor("on_loan")).toContain("state of seats is never on_loan");
  });

  it("CT-144 opens for a shape that is frozen at every depth: no door writes into a shape", () => {
    const frozen = <T,>(value: T): T => {
      if (typeof value === "object" && value !== null) Object.values(value).forEach(frozen);
      return Object.freeze(value);
    };
    const by = frozen(shapeWith());
    const from = { world: admitWorld(desk, by), shape: by, table: "loans", stateColumn: "state" };
    expect(admitTransition(from, admitRequest(giveBack)).expected).toBe("on_loan");
    expect(by).toStrictEqual(shape);
  });

  it("CT-144 control: a shape that was changed has another spec, and the world is not read with it", () => {
    const changed = shapeWith({ state: { kind: "text", nullable: false, values: ["lent"] } }, { spec: "library, with another state" });
    expect(refusal(() => admitTransition({ world, shape: changed, table: "loans", stateColumn: "state" }, admitRequest({ ...giveBack, expected: { state: "lent" } })))).toContain("was admitted for another spec");
  });

  it("CT-144 reads a uuid that no row has as a row that does not exist", () => {
    expect(ask({ target: id(99) }).target).toStrictEqual({ id: id(99), row: null });
  });

  it("CT-144 control: that uuid may be the user id of a person without a row", () => {
    expect(ask({ target: id(13) }).target).toStrictEqual({ id: id(13), row: null });
  });

  it("CT-144 takes every actor and every state of the column: who may do what is not judged here", () => {
    expect(desk.actors.map(({ key }) => ask({ actor: key }).actor.key)).toStrictEqual(desk.actors.map(({ key }) => key));
    expect(["on_loan", "returned"].map((state) => ask({ expected: { state } }).expected)).toStrictEqual(["on_loan", "returned"]);
  });

  it.each<readonly [string, () => unknown, string]>([
    ["a world that did not come through the door", () => ask({}, { world: desk }), "did not come through `admitWorld`"],
    ["a world of another spec", () => ask({}, { spec: "another" }), "was admitted for another spec"],
    ["a request that did not come through the door", () => admitTransition({ world, shape, table: "loans", stateColumn: "state" }, giveBack), "did not come through `admitRequest`"],
    ["a request that was refused at the door", () => {
      const asked = { ...giveBack, resend: "fresh" };
      refusal(() => admitRequest(asked));
      return admitTransition({ world, shape, table: "loans", stateColumn: "state" }, asked);
    }, "did not come through `admitRequest`"],
    ["a copy of an admitted request", () => admitTransition({ world, shape, table: "loans", stateColumn: "state" }, { ...admitRequest(giveBack) }), "did not come through `admitRequest`"],
    ["an actor who is not in the world", () => ask({ actor: "nobody" }), "there is no actor nobody in the world desk"],
    ["an input", () => ask({ input: { note: null } }), "takes no other input"],
    ["no target", () => ask({ target: null }), "needs a target"],
    ["a target that is neither a key nor a uuid", () => ask({ target: "nonsense" }), "nonsense is neither the key of a row nor a uuid"],
    ["a uuid in capitals", () => ask({ target: "AF000000-0000-4000-8000-000000000001" }), "is neither the key of a row nor a uuid"],
    ["the id of a row of the world", () => ask({ target: id(1) }), `${id(1)} is the id of a row of the world`],
    ["the id of a row of another table", () => ask({ target: id(11) }), `${id(11)} is the id of a row of the world`],
    ["the row of another table", () => ask({ target: "row-clerk" }), "row-clerk is a row of staff, and the operation is one of loans"],
    ["the row of another table, for another table", () => ask({ target: "open" }, { table: "staff" }), "open is a row of loans, and the operation is one of staff"],
    ["nothing expected", () => ask({ expected: {} }), "`expected` says which state the person saw, and nothing else"],
    ["another column expected", () => ask({ expected: { label: "on_loan" } }), "`expected` says which state the person saw, and nothing else"],
    ["one column more expected", () => ask({ expected: { state: "on_loan", label: "Atlas" } }), "`expected` says which state the person saw, and nothing else"],
    ["an expected null", () => ask({ expected: { state: null } }), "state of loans is never null"],
    ["a state that the column never has", () => ask({ expected: { state: "lent" } }), "state of loans is never lent"],
    ["a column without a list of states", () => ask({ expected: { label: "Atlas" } }, { stateColumn: "label" }), "label of loans is never Atlas"],
    ["a table that the shape does not have", () => ask({ target: id(99) }, { table: "books" }), "state of books is never on_loan"],
  ])("CT-144 refuses %s", (_title, run, says) => {
    expect(refusal(run)).toContain(says);
  });

  it("CT-144 control: the request without a change gets in", () => {
    expect(refusal(() => ask())).toBe("admitted");
  });
});

describe("CT-125 exported values of ./test-data", () => {
  it("CT-125 are the version, the error and the four doors, and all are frozen", () => {
    const { TESTDATA_VERSION: _version, ...rest } = testData;
    expect(Object.keys(rest).sort()).toStrictEqual(["WorldError", "admitRequest", "admitTransition", "admitWorld", "assertAdmitted"]);
    expect(Object.entries(rest).filter(([, value]) => !Object.isFrozen(value)).map(([name]) => name)).toStrictEqual([]);
  });

  it("CT-125 control: a function that nobody froze is found", () => {
    expect(Object.isFrozen(() => 1)).toBe(false);
  });
});
