import { describe, expect, it } from "vitest";
import { admitWorld, assertAdmitted, TESTDATA_VERSION, WorldError } from "@kaninabe/contract/test-data";
import type { ColumnShape, UniqueShape, World, WorldActor, WorldShape } from "@kaninabe/contract/test-data";
import { desk, id, loan, shape, shapeWith, withActor, withRow, withValues } from "./library-desk.ts";
import type { Values } from "./library-desk.ts";

// D-03a, arch/v3/interfaces.md 4.2 `./test-data`: what a world must satisfy. The book writes only the types; the promises are CT-131 to CT-142 of SPEC.md.

const admit = (world: World, by: WorldShape = shape): World => admitWorld(world, by);
/** Hands in a value that the types do not allow. */
const admitAnything = (given: object | string | number | boolean | null | undefined): unknown => Reflect.apply(admitWorld, undefined, [given, shape]);
const refusal = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    if (error instanceof WorldError) return error.message;
    throw error;
  }
  return "admitted";
};

describe("CT-131 version of the test data", () => {
  it("CT-131 is 1", () => {
    expect(TESTDATA_VERSION).toBe(1);
  });

  it("CT-131 control: data of the next version is told apart from data of this one", () => {
    const current = (version: number): boolean => version === TESTDATA_VERSION;
    expect([1, 2].map(current)).toStrictEqual([true, false]);
  });
});

describe("CT-132 the admitted world", () => {
  /** Every object that is reachable from the value. */
  const objects = (value: unknown): object[] => (typeof value === "object" && value !== null ? [value, ...Object.values(value).flatMap(objects)] : []);

  it("CT-132 has the content that was handed in", () => {
    expect(admit(desk)).toStrictEqual(desk);
  });

  it("CT-132 is frozen at every depth", () => {
    const found = objects(admit(desk));
    expect(found.length).toBeGreaterThan(desk.rows.length * 2);
    expect(found.filter((one) => !Object.isFrozen(one))).toStrictEqual([]);
  });

  it("CT-132 shares no object with what was handed in, which stays as it was", () => {
    const given = structuredClone(desk);
    const taken = new Set(objects(given));
    const world = admit(given);
    expect(objects(world).filter((one) => taken.has(one))).toStrictEqual([]);
    expect(objects(given).filter((one) => Object.isFrozen(one))).toStrictEqual([]);
    Object.assign(given.rows[0]?.values ?? {}, { state: "returned" });
    expect(world).toStrictEqual(desk);
  });

  it("CT-132 shares nothing with a world that was handed in half frozen, and admits an admitted one as another copy", () => {
    const given = structuredClone(desk);
    [given, given.rows, given.rows[0], given.actors].forEach((one) => Object.freeze(one));
    const world = admit(given);
    const taken = new Set([...objects(given), ...objects(world)]);
    expect(objects(admit(given)).filter((one) => taken.has(one))).toStrictEqual([]);
    expect(objects(admit(world)).filter((one) => taken.has(one))).toStrictEqual([]);
  });

  it("CT-132 control: an object without a prototype is a plain one", () => {
    expect(admit(Object.assign(Object.create(null), desk))).toStrictEqual(desk);
  });
});

describe("CT-133 what a JSON text cannot say", () => {
  class Row {
    readonly label = "Atlas";
  }
  const first = desk.rows[0];
  const hole = [...desk.rows];
  hole.length += 1;
  const inItself: Record<string, unknown> = { ...desk };
  inItself["rows"] = [inItself];
  const listOfAnotherClass = Object.setPrototypeOf([...desk.rows], Object.create(Array.prototype));

  it("CT-133 refuses a function, wherever a value stands", () => {
    expect(refusal(() => admitAnything({ ...desk, id: () => "desk" }))).toContain("the world.id is no value of a JSON text");
    expect(refusal(() => admitAnything(withRow("done", { values: { ...first?.values, fee: () => "1" } })))).toContain("the world.rows.1.values.fee is no value of a JSON text");
  });

  it("CT-133 control: what a JSON text can say gets in at the same places, also in objects without a prototype", () => {
    const bare = <T extends object>(value: T): T => Object.assign(Object.create(null), value);
    expect(refusal(() => admit(JSON.parse(JSON.stringify(desk))))).toBe("admitted");
    expect(admit({ ...desk, rows: desk.rows.map((row) => bare({ ...row, values: bare(row.values) })), actors: desk.actors.map(bare) })).toStrictEqual(desk);
  });

  it.each<readonly [string, object | string | number | boolean | null | undefined]>([
    ["undefined", undefined],
    ["a function", { ...desk, id: () => "desk" }],
    ["a bigint", withRow("open", { values: { ...first?.values, renewals: 1n } })],
    ["not a number", withValues("open", { renewals: Number.NaN })],
    ["infinity", withValues("open", { renewals: Number.POSITIVE_INFINITY })],
    ["minus zero", withValues("open", { renewals: -0 })],
    ["a member that is there and undefined", withRow("open", { values: { ...first?.values, fee: undefined } })],
    ["a value that is not enumerable", withRow("open", { values: Object.defineProperty({ ...first?.values }, "label", { value: "Atlas", enumerable: false }) })],
    ["a member that is not enumerable", Object.defineProperty({ ...desk }, "now", { value: desk.now, enumerable: false })],
    ["a getter", { ...desk, get now() { return desk.now; } }],
    ["a symbol", { ...desk, [Symbol("x")]: 1 }],
    ["a symbol deep inside", withRow("open", { values: { ...first?.values, [Symbol("x")]: 1 } })],
    ["a list with a getter", { ...desk, rows: Object.defineProperty([...desk.rows], "0", { get: () => first, enumerable: true }) }],
    ["a list with a symbol", { ...desk, rows: Object.assign([...desk.rows], { [Symbol("x")]: 1 }) }],
    ["a list with an element that is not enumerable", { ...desk, rows: Object.defineProperty([...desk.rows], "0", { enumerable: false }) }],
    ["a Date", { ...desk, now: new Date(desk.now) }],
    ["a Map", withRow("open", { values: new Map() })],
    ["an object of a class", withRow("open", { values: new Row() })],
    ["a list of another class", { ...desk, rows: listOfAnotherClass }],
    ["a list without a prototype", { ...desk, rows: Object.setPrototypeOf([...desk.rows], null) }],
    ["a list with a hole", { ...desk, rows: hole }],
    ["a list with a name", { ...desk, rows: Object.assign([...desk.rows], { extra: 1 }) }],
    ["a list with a name in place of a hole", { ...desk, rows: Object.assign(hole.slice(), { extra: 1 }) }],
    ["a value that is a list", withRow("open", { values: { ...first?.values, label: ["Atlas"] } })],
    ["a world in itself", inItself],
  ])("CT-133 refuses %s", (_title, given) => {
    expect(refusal(() => admitAnything(given))).toMatch(/is no value of a JSON text|that is no plain value|is no plain object|with holes or with names|nested too deep/u);
  });
});

describe("CT-134 members", () => {
  it.each<readonly [string, object | string | null]>([
    ["null", null],
    ["a text", "desk"],
    ["a list", []],
    ["one member more in the world", { ...desk, zone: "UTC" }],
    ["a member of the world that is called length", { ...desk, length: 4 }],
    ["a member that every object inherits", { ...desk, toString: "x" }],
    ["a member that is called __proto__", { ...desk, rows: [JSON.parse('{"__proto__":"x","aggregate":"loan","table":"loans","key":"open","values":{}}')] }],
    ["one member more in a row", withRow("open", { owner: "x" })],
    ["one member more in the last row", withRow("row-auditor", { owner: "x" })],
    ["one member more in the last actor", { ...desk, actors: desk.actors.map((actor) => (actor.key === "visitor" ? { ...actor, roles: [] } : actor)) }],
    ["one member more in an actor", { ...desk, actors: desk.actors.map((actor) => ({ ...actor, roles: [] })) }],
    ["a key of a later row that is a number", withRow("done", { key: 7 })],
    ["a later actor of no assurance", { ...desk, actors: desk.actors.map((actor) => (actor.key === "stranger" ? { ...actor, assurance: "triple" } : actor)) }],
    ["a row that is a text", { ...desk, rows: ["open"] }],
    ["an actor that is null", { ...desk, actors: [null] }],
    ["values that are a list", withRow("open", { values: [] })],
    ["a position of no version", { ...desk, actors: [{ ...desk.actors[0], position: "session_ended" }] }],
    ["an assurance of no version", { ...desk, actors: [{ ...desk.actors[0], assurance: "triple" }] }],
  ])("CT-134 refuses %s", (_title, given) => {
    expect(refusal(() => admitAnything(given))).toMatch(/is no object|that nobody reads|is missing or of another type/u);
  });

  const without = (value: object, name: string): object => Object.fromEntries(Object.entries(value).filter(([key]) => key !== name));
  const [row, actor] = [desk.rows[0] ?? {}, desk.actors[0] ?? {}];
  const members = [
    ...Object.keys(desk).map((name) => ({ what: "the world", name, put: (change: (value: object) => object): object => change(desk) })),
    ...Object.keys(row).map((name) => ({ what: "row 0", name, put: (change: (value: object) => object): object => ({ ...desk, rows: [change(row)] }) })),
    ...Object.keys(actor).map((name) => ({ what: "actor 0", name, put: (change: (value: object) => object): object => ({ ...desk, actors: [change(actor)] }) })),
  ];

  it.each(members)("CT-134 refuses $what without $name, and with a number or a truth value there", ({ what, name, put }) => {
    const says = `${name} of ${what} is missing or of another type`;
    expect(refusal(() => admitAnything(put((value) => without(value, name))))).toContain(says);
    expect(refusal(() => admitAnything(put((value) => ({ ...value, [name]: 1 }))))).toContain(says);
    expect(refusal(() => admitAnything(put((value) => ({ ...value, [name]: true }))))).toContain(says);
  });

  it("CT-134 lets only role, row and userId of an actor be null", () => {
    const nullable = members.filter(({ name, what, put }) => !refusal(() => admitAnything(put((value) => ({ ...value, [name]: null })))).includes(`${name} of ${what} is missing`));
    expect(nullable.map(({ what, name }) => `${what} ${name}`).sort()).toStrictEqual(["actor 0 role", "actor 0 row", "actor 0 userId"]);
  });

  it("CT-134 control: the desk itself has the members, and a world may have no rows and no actors", () => {
    expect(refusal(() => admit(desk))).toBe("admitted");
    expect(refusal(() => admit({ ...desk, rows: [], actors: [] }))).toBe("admitted");
  });
});

describe("CT-135 the clock of a world", () => {
  it("CT-135 refuses a fourth digit below the second, which the clock of the runtime does not count", () => {
    expect(refusal(() => admit({ ...desk, now: "2027-01-05T09:00:00.0001Z" }))).toContain("now: 2027-01-05T09:00:00.0001Z is no date-time");
  });

  it("CT-135 control: takes three digits, and a column takes the fourth", () => {
    expect(refusal(() => admit({ ...desk, now: "2027-01-05T09:00:00.001Z" }))).toBe("admitted");
    expect(refusal(() => admit(withValues("open", { due_at: "2027-01-05T09:00:00.0001Z" })))).toBe("admitted");
  });

  it.each(["2027-01-05T09:00:00Z", "2027-01-05T09:00:00.001Z", "2028-02-29T23:59:59.12Z"])("CT-135 control: takes %s", (now) => {
    expect(admit({ ...desk, now }).now).toBe(now);
  });

  it.each(["2027-01-05T09:00:00.100Z", "2027-01-05T09:00:60Z", "2027-01-05T09:60:00Z", "0000-01-05T09:00:00Z", "2027-01-05t09:00:00z", "2027-01-05T09:00:00Z\n", "2027-01-05T09:00:00+00:00", "2027-01-05 09:00:00Z", "2027-02-29T09:00:00Z", "2027-01-05T24:00:00Z", "2027-01-05", ""])("CT-135 refuses %j", (now) => {
    expect(refusal(() => admit({ ...desk, now }))).toContain(`now: ${now} is no date-time`);
  });
});

describe("CT-136 keys and ids", () => {
  it.each<readonly [string, World, string]>([
    ["two rows of one key", { ...desk, rows: [...desk.rows, loan("open", 3)] }, "two rows have the key open"],
    ["two actors of one key", { ...desk, actors: [...desk.actors, ...desk.actors.slice(-1)] }, "two actors have the key visitor"],
    ["two actors of one key that do not stand side by side", { ...desk, actors: [...desk.actors, ...desk.actors.slice(0, 1)] }, "two actors have the key librarian"],
    ["two rows of one key in two tables", withRow("row-clerk", { key: "open" }), "two rows have the key open"],
    ["two rows of one id in one table", { ...desk, rows: [...desk.rows, loan("again", 1)] }, `two rows have the id ${id(1)}`],
    ["two rows of one id in two tables", { ...desk, rows: [...desk.rows, loan("again", 12)] }, `two rows have the id ${id(12)}`],
    ["a row key that is a uuid", { ...desk, rows: [...desk.rows, loan(id(3), 3)] }, "the key of a row is no uuid"],
    ["a row key that is a uuid in another table", withRow("row-clerk", { key: id(3) }), "the key of a row is no uuid"],
  ])("CT-136 refuses %s", (_title, world, says) => {
    expect(refusal(() => admit(world))).toContain(says);
  });

  it("CT-136 refuses an id that is no uuid, also in a table whose shape allows it", () => {
    const loose = (kind: ColumnShape): WorldShape => shapeWith({ id: kind });
    expect(refusal(() => admit(withValues("open", { id: "1" }), loose({ kind: "text", nullable: false })))).toContain("open: the id of a row is a uuid");
    expect(refusal(() => admit(withValues("open", { id: null }), loose({ kind: "uuid", nullable: true })))).toContain("open: the id of a row is a uuid");
  });

  it("CT-136 refuses a row of a table without an id", () => {
    const bare: WorldShape = { ...shape, tables: [...shape.tables, { table: "notes", aggregate: "note", columns: [], uniques: [] }] };
    expect(refusal(() => admit({ ...desk, rows: [...desk.rows, { aggregate: "note", table: "notes", key: "note", values: {} }] }, bare))).toContain("note: the id of a row is a uuid");
  });

  it("CT-136 control: a row and an actor may have one key, and a key in capitals is no uuid", () => {
    expect(refusal(() => admit({ ...desk, rows: [...desk.rows, loan("visitor", 3), loan("AF000000-0000-4000-8000-000000000001", 4)] }))).toBe("admitted");
  });

  it("CT-136 control: another key and another id get in, and one person may be two actors", () => {
    const [librarian] = desk.actors;
    const twice = librarian === undefined ? [] : [{ ...librarian, key: "librarian-once", assurance: "single" } satisfies WorldActor];
    expect(refusal(() => admit({ ...desk, rows: [...desk.rows, loan("third", 3)], actors: [...desk.actors, ...twice] }))).toBe("admitted");
  });
});

describe("CT-137 rows and their table", () => {
  const without = (name: string): World => withRow("open", { values: Object.fromEntries(Object.entries(desk.rows[0]?.values ?? {}).filter(([key]) => key !== name)) });

  it.each<readonly [string, World, string]>([
    ["a table that the shape does not have", withRow("open", { table: "books" }), "open: there is no table books"],
    ["the aggregate of another table", withRow("open", { aggregate: "staff" }), "open: the rows of loans are of loan"],
    ["the aggregate of another table, in the other table", withRow("row-clerk", { aggregate: "loan" }), "row-clerk: the rows of staff are of staff"],
    ["a column that the table does not have", withValues("open", { colour: "red" }), "open: loans has no column colour"],
    ["a column that the table does not have, also with a null", withValues("row-clerk", { colour: null }), "row-clerk: staff has no column colour"],
    ["a column that is left out", without("state"), "open: state is left out"],
    ["a nullable column that is left out", without("fee"), "open: fee is left out"],
    ["a null where the column takes none", withValues("open", { label: null }), "open: label is never null"],
  ])("CT-137 refuses %s", (_title, world, says) => {
    expect(refusal(() => admit(world))).toContain(says);
  });

  it("CT-137 reads a column that is left out as left out, also when every object has a member of that name", () => {
    const more: readonly (readonly [string, ColumnShape])[] = [["constructor", { kind: "text", nullable: true }]];
    expect(refusal(() => admit(desk, shapeWith(Object.fromEntries(more))))).toContain("open: constructor is left out");
  });

  it("CT-137 names every problem of the rows at once", () => {
    const both = { ...desk, rows: [loan("open", 1, { label: null }), loan("done", 2, { state: "lost" })] };
    expect(refusal(() => admit(both))).toMatch(/open: label is never null\ndone: "lost" is not how state is written/u);
  });

  it("CT-137 names every problem of one row at once", () => {
    const says = refusal(() => admit(withValues("open", { colour: "red", label: null, state: "lent" })));
    expect(says.split("\n").slice(1)).toStrictEqual(["open: loans has no column colour", "open: label is never null", 'open: "lent" is not how state is written (text)']);
  });

  it("CT-137 control: a null where the column takes one gets in", () => {
    expect(refusal(() => admit(withValues("open", { fee: null })))).toBe("admitted");
  });
});

/** The refusal of one value in one column of the open loan. */
const put = (column: string, value: Values[string], by: WorldShape = shape): string => refusal(() => admit(withValues("open", { [column]: value }), by));

describe("CT-138 how a value is written", () => {
  const digits = (n: number): string => "9".repeat(n);
  const FORMS: Readonly<Record<string, { readonly takes: readonly Values[string][]; readonly refuses: readonly Values[string][] }>> = {
    id: { takes: [id(7), "af000000-0000-0000-0000-000000000001"], refuses: ["AF000000-0000-4000-8000-000000000001", id(7).replaceAll("-", ""), `{${id(7)}}`, "0000000000004-0008-0000-00000-0000001", "g0000000-0000-4000-8000-000000000001", `${id(7)}\n`, `a${id(7)}`, "", 7] },
    label: { takes: ["", "Atlas", "日本", "\u{1F4D6}".repeat(5), "a\nb", "a\tb", "a\u2028b", "\u0001\r\uFEFF\u007F"], refuses: ["\uD800", "a\uDC00", "a\0", 5, true] },
    renewals: { takes: [0, -1, 2 ** 31 - 1, -(2 ** 31)], refuses: [2 ** 31, -(2 ** 31) - 1, 0.5, "1", true] },
    fee: {
      takes: ["0", "0.0", "3", "3.0", "-3.10", "-0.01", "-0.10", "0.5", "10", `${digits(31)}.${digits(30)}`],
      refuses: ["-0", "-0.0", "-0.000", "03", "-03", "00", "+3", ".5", "3.", "3e2", "1,5", " 3", "3\n", "", "NaN", `1${digits(31)}`, `-1${digits(31)}`, `0.${digits(31)}`, `0.${digits(30)}0`, 3],
    },
    lost: { takes: [true, false], refuses: ["true", 1, 0] },
    day: { takes: ["2027-01-31", "2028-02-29", "2000-02-29", "0001-01-01", "9999-12-31"], refuses: ["2027-02-29", "2100-02-29", "2027-02-30", "2027-13-01", "2027-00-10", "2027-01-00", "0000-01-01", "20270101", "2027-1-1", "2027-01-01T00:00", "2027-01-01T00:00:00Z", "infinity", "", 20270101] },
    due_at: {
      takes: ["2027-01-01T00:00:00Z", "2027-01-01T23:59:59.999999Z", "2027-01-01T00:00:00.000001Z", "2027-01-01T00:00:00.1Z", "2028-02-29T19:30:00Z"],
      refuses: ["2027-01-01T00:00:00.0000001Z", "2027-01-01T00:00:00.10Z", "2027-01-01T00:00:00.000000Z", "2027-01-01T00:00:00.Z", "2027-01-01T00:00:00+00:00", "2027-01-01T00:00:00", "2027-01-01t00:00:00z", "2027-01-01 00:00:00Z", "2026-12-31T23:59:60Z", "2027-01-01T00:60:00Z", "2027-01-01T24:00:00Z", "2027-02-29T00:00:00Z", "0000-01-01T00:00:00Z", "2027-01-01T00:00:00Z\n", "12027-01-01T00:00:00Z", "infinity", 0],
    },
  };
  const rows = (side: "takes" | "refuses"): readonly (readonly [string, Values[string]])[] => Object.entries(FORMS).flatMap(([column, form]) => form[side].map((value): readonly [string, Values[string]] => [column, value]));

  it("CT-138 has forms for a column of every kind", () => {
    const columns = shape.tables[0]?.columns ?? [];
    const kinds = new Set(columns.filter(([name]) => Object.hasOwn(FORMS, name)).map(([, { kind }]) => kind));
    expect([...kinds].sort()).toStrictEqual(["boolean", "date", "datetime", "decimal", "integer", "text", "uuid"]);
  });

  it("CT-138 refuses a value of every other type than the column's", () => {
    expect(put("renewals", "1")).toContain('"1" is not how renewals is written (integer)');
    expect(put("lost", 1)).toContain("1 is not how lost is written (boolean)");
  });

  it("CT-138 control: takes the value of that type", () => {
    expect([put("renewals", 1), put("lost", true)]).toStrictEqual(["admitted", "admitted"]);
  });

  it.each(rows("refuses"))("CT-138 refuses in %s the value %j", (column, value) => {
    expect(put(column, value)).toContain(`${JSON.stringify(value)} is not how ${column} is written`);
  });

  it.each(rows("takes"))("CT-138 control: takes in %s the value %j", (column, value) => {
    expect(put(column, value)).toBe("admitted");
  });
});

describe("CT-139 limits of a column", () => {
  const one = (column: string, limits: Partial<ColumnShape> & Pick<ColumnShape, "kind">): WorldShape => shapeWith({ [column]: { nullable: true, ...limits } });
  const LIMITS: readonly { readonly column: string; readonly by: WorldShape; readonly takes: readonly Values[string][]; readonly refuses: readonly Values[string][] }[] = [
    { column: "renewals", by: one("renewals", { kind: "integer", min: 1, max: 3 }), takes: [1, 3], refuses: [0, 4] },
    { column: "renewals", by: one("renewals", { kind: "integer", max: 0 }), takes: [0, -5], refuses: [1] },
    { column: "renewals", by: one("renewals", { kind: "integer", min: 0 }), takes: [0, 5], refuses: [-1] },
    { column: "renewals", by: one("renewals", { kind: "integer", min: -4 }), takes: [-4], refuses: [-5] },
    { column: "renewals", by: one("renewals", { kind: "integer", min: 1.5, max: 3.5 }), takes: [2, 3], refuses: [1, 4] },
    // a number of JavaScript would round these to the limit
    { column: "fee", by: one("fee", { kind: "decimal", min: 1, max: 3 }), takes: ["1", "1.0", "3", "3.000", "2.5"], refuses: ["0.99999999999999999999", "3.00000000000000000001", "-2", "10"] },
    { column: "fee", by: one("fee", { kind: "decimal", min: -1.5, max: 0 }), takes: ["-1.5", "-1.50", "0", "-0.5"], refuses: ["-1.51", "0.01"] },
    { column: "fee", by: one("fee", { kind: "decimal", min: 1e-7, max: 1e21 }), takes: ["0.0000001", "1000000000000000000000"], refuses: ["0.00000009", "1000000000000000000000.1"] },
    { column: "label", by: shape, takes: ["\u{1F4D6}".repeat(5)], refuses: ["Atlas1", "\u{1F4D6}".repeat(6), "e\u0301".repeat(3)] },
    { column: "label", by: one("label", { kind: "text", maxLength: 0 }), takes: [""], refuses: ["a"] },
    { column: "label", by: one("label", { kind: "text" }), takes: ["a longer label"], refuses: [] },
    { column: "label", by: one("label", { kind: "text", values: ["a", "abc"], maxLength: 2 }), takes: ["a"], refuses: ["b", "abc"] },
    { column: "state", by: shape, takes: ["returned"], refuses: ["lent", "Returned", "returned ", ""] },
    { column: "state", by: one("state", { kind: "text", values: [] }), takes: [null], refuses: [""] },
  ];

  it("CT-139 holds a number to both ends", () => {
    const by = one("renewals", { kind: "integer", min: 1, max: 3 });
    expect([0, 4].map((value) => put("renewals", value, by).includes("is not how renewals is written"))).toStrictEqual([true, true]);
  });

  it("CT-139 control: both ends themselves get in", () => {
    const by = one("fee", { kind: "decimal", min: 1, max: 3 });
    expect(["1", "3"].map((value) => put("fee", value, by))).toStrictEqual(["admitted", "admitted"]);
  });

  /** The refusal of one value, in a world without the other loan: that one would be refused by some of the limits too. */
  const alone = (column: string, value: Values[string], by: WorldShape): string => refusal(() => admit({ ...desk, rows: [loan("open", 1, { [column]: value }), ...desk.rows.filter(({ table }) => table !== "loans")] }, by));

  it.each(LIMITS)("CT-139 holds for $column: refuses $refuses", ({ column, by, refuses }) => {
    expect(refuses.filter((value) => alone(column, value, by).includes(`open: ${JSON.stringify(value)} is not how ${column} is written`))).toStrictEqual(refuses);
  });

  it.each(LIMITS)("CT-139 control: for $column takes $takes", ({ column, by, takes }) => {
    expect(takes.filter((value) => alone(column, value, by) !== "admitted")).toStrictEqual([]);
  });
});

describe("CT-139 limits that are not compared", () => {
  const VALUES: readonly (readonly [string, ColumnShape["kind"], Values[string]])[] = [["fee", "decimal", "1"], ["renewals", "integer", 1]];
  const NOT_FINITE = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN];
  const limits = VALUES.flatMap(([column, kind, value]) => NOT_FINITE.flatMap((limit) => [{ column, kind, value, limit, side: "min" }, { column, kind, value, limit, side: "max" }]));

  it.each(limits)("CT-139 refuses the $side $limit of $kind, which is not finite", ({ column, kind, value, limit, side }) => {
    expect(put(column, value, shapeWith({ [column]: { kind, nullable: true, [side]: limit } }))).toContain(`the limit ${String(limit)} is not finite`);
  });

  it.each<readonly [string, Values[string], ColumnShape]>([
    ["day", "2027-01-31", { kind: "date", nullable: true, values: ["2028-01-01"], min: 9, max: 1, maxLength: 1 }],
    ["due_at", "2027-01-01T00:00:00Z", { kind: "datetime", nullable: true, values: [], min: 9, max: 1, maxLength: 1 }],
    ["lost", true, { kind: "boolean", nullable: true, values: [], min: 9, max: 1, maxLength: 1 }],
    ["id", id(1), { kind: "uuid", nullable: false, values: [], min: 9, max: 1, maxLength: 1 }],
    ["fee", "12.5", { kind: "decimal", nullable: true, values: [], maxLength: 1 }],
    ["renewals", 12, { kind: "integer", nullable: true, values: [], maxLength: 1 }],
    ["label", "Atlas", { kind: "text", nullable: false, min: 9, max: 1 }],
  ])("CT-139 control: does not read in %s a limit that its kind does not have", (column, value, by) => {
    expect(put(column, value, shapeWith({ [column]: by }))).toBe("admitted");
  });
});

describe("CT-140 unique columns", () => {
  const keptApart = (unique: Partial<UniqueShape>): WorldShape => ({ ...shape, tables: shape.tables.map((table) => (table.table === "loans" ? { ...table, uniques: [{ name: "loans_once", columns: ["renewals"], where: null, ...unique }] } : table)) });
  const two = (one: Values, other: Values): World => ({ ...desk, rows: [loan("open", 1, one), loan("done", 2, other), ...desk.rows.slice(2)] });
  const many = { source: "renewals > 1", holds: ({ renewals }: Values): boolean => typeof renewals === "number" && renewals > 1 };
  const both = ["renewals", "fee"];

  it.each<readonly [string, World, Partial<UniqueShape>]>([
    ["the same value twice", two({ renewals: 1 }, { renewals: 1 }), {}],
    ["the same two values twice", two({ renewals: 1, fee: "1" }, { renewals: 1, fee: "1" }), { columns: both }],
    ["one decimal with more zeros", two({ fee: "3.1" }, { fee: "3.10" }), { columns: ["fee"] }],
    ["one negative decimal with more zeros", two({ fee: "-3.1" }, { fee: "-3.10" }), { columns: ["fee"] }],
    ["one whole decimal with zeros", two({ fee: "3" }, { fee: "3.00" }), { columns: ["fee"] }],
    ["a zero with a zero after the point", two({ fee: "0" }, { fee: "0.0" }), { columns: ["fee"] }],
    ["a ten with a zero after the point", two({ fee: "10" }, { fee: "10.0" }), { columns: ["fee"] }],
    ["one empty text twice", two({ label: "" }, { label: "" }), { columns: ["label"] }],
    ["one false twice", two({ lost: false }, { lost: false }), { columns: ["lost"] }],
    ["one day twice", two({ day: "2027-01-01" }, { day: "2027-01-01" }), { columns: ["day"] }],
    ["the same value twice where the condition holds", two({ renewals: 2 }, { renewals: 2 }), { where: many }],
  ])("CT-140 refuses %s", (_title, world, unique) => {
    expect(refusal(() => admit(world, keptApart(unique)))).toContain("(loans_once)");
  });

  it.each<readonly [string, World, Partial<UniqueShape>]>([
    ["two values", two({ renewals: 1 }, { renewals: 2 }), {}],
    ["two nulls", two({}, {}), {}],
    ["two nulls where the condition holds", two({}, {}), { where: { source: "renewals is null", holds: ({ renewals }) => renewals === null } }],
    ["texts that differ in one capital", two({ label: "atlas" }, { label: "Atlas" }), { columns: ["label"] }],
    ["two columns that only look the same side by side", two({ label: "a,b", state: "on_loan" }, { label: "a", state: "on_loan" }), { columns: ["label", "state"] }],
    ["a null in one of two columns", two({ renewals: 1 }, { renewals: 1 }), { columns: both }],
    ["one of two values that differs", two({ renewals: 1, fee: "1" }, { renewals: 1, fee: "2" }), { columns: both }],
    ["decimals with a zero after the point that counts", two({ fee: "3.05" }, { fee: "35" }), { columns: ["fee"] }],
    ["decimals with a zero between two digits", two({ fee: "3.101" }, { fee: "3.11" }), { columns: ["fee"] }],
    ["decimals whose zeros count", two({ fee: "10" }, { fee: "1" }), { columns: ["fee"] }],
    ["decimals that a number of JavaScript would round to one", two({ fee: "12345678901234567890.1" }, { fee: "12345678901234567890.2" }), { columns: ["fee"] }],
    ["the same value twice where the condition holds for one of them", two({ renewals: 1 }, { renewals: 1, state: "returned" }), { where: { source: "state = 'on_loan'", holds: ({ state }) => state === "on_loan" } }],
    ["a text that only looks like a decimal", two({ label: "3.1" }, { label: "3.10" }), { columns: ["label"] }],
    ["the same value twice where the condition does not hold", two({ renewals: 1 }, { renewals: 1 }), { where: many }],
  ])("CT-140 control: takes %s", (_title, world, unique) => {
    expect(refusal(() => admit(world, keptApart(unique)))).toBe("admitted");
  });

  it("CT-140 looks at every rule of a table, and at rows that do not stand side by side", () => {
    const rules = ["renewals", "fee"].map((column): UniqueShape => ({ name: `${column}_once`, columns: [column], where: null }));
    const by: WorldShape = { ...shape, tables: shape.tables.map((table) => (table.table === "loans" ? { ...table, uniques: rules } : table)) };
    const apart = { ...desk, rows: [loan("open", 1, { fee: "1" }), loan("other", 3, { fee: "2" }), loan("done", 2, { fee: "1" }), ...desk.rows.slice(2)] };
    expect(refusal(() => admit(apart, by))).toContain("(fee_once)");
  });

  it("CT-140 looks at every table", () => {
    const by: WorldShape = { ...shape, tables: shape.tables.map((table) => (table.table === "staff" ? { ...table, uniques: [{ name: "one_auditor_or_none", columns: ["is_auditor"], where: null }] } : table)) };
    expect(refusal(() => admit(desk, by))).toContain("(one_auditor_or_none)");
  });

  it("CT-140 control: rows of another table are not looked at", () => {
    expect(desk.rows.filter(({ table }) => table === "staff").length).toBeGreaterThan(1);
    expect(refusal(() => admit(withValues("open", { lost: true }), keptApart({ columns: ["lost"] })))).toBe("admitted");
  });
});

describe("CT-141 who the actors are", () => {
  it.each<readonly [string, World, string]>([
    ["a user id that is no uuid", withActor("stranger", { userId: "13" }), "stranger: the user id is no uuid"],
    ["an empty user id", withActor("stranger", { userId: "" }), "stranger: the user id is no uuid"],
    ["a user id in capitals", withActor("stranger", { userId: "AF000000-0000-4000-8000-000000000001" }), "stranger: the user id is no uuid"],
    ["a second actor of one person, of whom another thing is said", { ...desk, actors: [...desk.actors, ...withActor("librarian", { key: "again", role: null }).actors.slice(0, 1)] }, "again: by the rows the role is librarian, not null"],
    ["the row of somebody else", withActor("librarian", { row: "row-clerk" }), "librarian: by the rows the row is row-librarian, not row-clerk"],
    ["an own row that is not named", withActor("clerk", { row: null }), "clerk: by the rows the row is row-clerk, not null"],
    ["a row for a person who has none", withActor("stranger", { row: "row-clerk" }), "stranger: by the rows the row is null, not row-clerk"],
    ["a role that the row does not give", withActor("clerk", { role: "librarian" }), "clerk: by the rows the role is null, not librarian"],
    ["a role that the row gives and nobody names", withActor("librarian", { role: null }), "librarian: by the rows the role is librarian, not null"],
    ["another role than the row gives", withActor("librarian", { role: "auditor" }), "librarian: by the rows the role is librarian, not auditor"],
    ["the role that a row alone gives", withActor("clerk", { role: "member" }), "clerk: by the rows the role is null, not member"],
    ["a role for a person without a row", withActor("stranger", { role: "member" }), "stranger: by the rows the role is null, not member"],
    ["a role for nobody", withActor("visitor", { role: "librarian" }), "visitor: by the rows the role is null, not librarian"],
    ["a row for nobody", withActor("visitor", { row: "row-clerk" }), "visitor: by the rows the row is null, not row-clerk"],
    ["nobody, and sure of it", withActor("visitor", { assurance: "multi" }), "visitor: nobody has made sure who an anonymous person is"],
  ])("CT-141 refuses %s", (_title, world, says) => {
    expect(refusal(() => admit(world))).toContain(says);
  });

  const POSITIONS = ["holder", "row_without_claim", "no_row", "anonymous"] as const;

  it.each(desk.actors)("CT-141 takes one position only for $key", ({ key, position }) => {
    expect(POSITIONS.filter((other) => refusal(() => admit(withActor(key, { position: other }))) === "admitted")).toStrictEqual([position]);
  });

  it("CT-141 refuses a person whose row gives two roles, since an actor names one", () => {
    expect(refusal(() => admit(withValues("row-librarian", { is_auditor: true })))).toContain("row-librarian: the row gives more than one role");
    expect(refusal(() => admit(withValues("row-auditor", { is_librarian: true })))).toContain("row-auditor: the row gives more than one role");
  });

  it("CT-141 control: a row that gives two roles gets in when no actor is that person", () => {
    const both = withValues("row-librarian", { is_auditor: true });
    expect(refusal(() => admit({ ...both, actors: both.actors.filter(({ key }) => key !== "librarian") }))).toBe("admitted");
  });

  it.each(["librarian", "clerk", "stranger", "auditor"])("CT-141 control: takes both assurances for %s, who has a user id", (key) => {
    expect((["single", "multi"] as const).map((assurance) => refusal(() => admit(withActor(key, { assurance }))))).toStrictEqual(["admitted", "admitted"]);
  });

  it("CT-141 refuses an actor whose one claim gives two roles", () => {
    expect(refusal(() => admit(desk, { ...shape, roles: [...shape.roles, { id: "boss", claim: "is_librarian" }] }))).toContain("row-librarian: the row gives more than one role");
  });

  it("CT-141 control: a column that is not true gives no role, whatever its text is", () => {
    const by: WorldShape = { ...shape, actorTable: "loans", roles: [{ id: "reader", claim: "label" }] };
    const reader: WorldActor = { key: "reader", position: "row_without_claim", role: null, row: "open", userId: id(1), assurance: "single" };
    expect(refusal(() => admit({ ...desk, actors: [reader] }, by))).toBe("admitted");
  });

  it("CT-141 looks for the own row in the table of the people only", () => {
    expect(refusal(() => admit(withActor("stranger", { userId: id(1) })))).toBe("admitted");
    expect(refusal(() => admit(withActor("stranger", { userId: id(1) }), { ...shape, actorTable: "loans" }))).toContain("stranger: by the rows the position is row_without_claim, not no_row");
    expect(refusal(() => admit(desk, { ...shape, actorTable: null }))).toContain("clerk: by the rows the position is no_row, not row_without_claim");
  });

  it("CT-141 control: a claim that is null gives no role, and the desk itself gets in", () => {
    expect(refusal(() => admit(withValues("row-clerk", { is_librarian: null })))).toBe("admitted");
    expect(refusal(() => admit(desk))).toBe("admitted");
  });
});

describe("CT-142 the reader of a world", () => {
  const world = admit(desk);

  it("CT-142 refuses a world that did not come through the door, also when it is a copy of one that did", () => {
    expect(refusal(() => { assertAdmitted(desk, shape); })).toContain("the world desk did not come through `admitWorld`");
    expect(refusal(() => { assertAdmitted({ ...world }, shape); })).toContain("did not come through");
  });

  it("CT-142 refuses the very object that was handed in, whether it was admitted or refused", () => {
    const [good, badMember, badRow] = [structuredClone(desk), { ...desk, zone: "UTC" }, withValues("open", { state: "lent" })];
    [good, badMember, badRow].forEach((given) => refusal(() => admit(given)));
    expect([good, badMember, badRow].map((given) => refusal(() => { assertAdmitted(given, shape); }))).toStrictEqual(Array.from({ length: 3 }, () => "the world desk did not come through `admitWorld`"));
  });

  it.each(["library, with another guard", "lib", "Library", "library "])("CT-142 refuses a world of another spec, also when the tables are the same: %j", (spec) => {
    expect(refusal(() => { assertAdmitted(world, { ...shape, spec }); })).toContain("the world desk was admitted for another spec");
  });

  it("CT-142 control: the shape of the same spec opens it, whichever object it is", () => {
    expect(refusal(() => { assertAdmitted(world, structuredClone(shape)); })).toBe("admitted");
  });
});
