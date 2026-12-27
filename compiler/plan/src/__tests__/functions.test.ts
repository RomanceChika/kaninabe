import type { SqlScalarType } from "@kaninabe/contract/plan";
import { CLOCK, fixedIdent, functionKey, idOf, madeFunction, REFUSE_OPERATION, REFUSE_READER } from "@kaninabe/plan";
import type { PgElement, PgType, PlatformRoleSlot, QName, SchemaSlot } from "@kaninabe/plan";
import { describe, expect, it } from "vitest";

const named = (name: string, schema: SchemaSlot = "base"): QName => ({ schema, name: fixedIdent(name) });
const SCALARS = ["uuid", "text", "boolean", "integer", "bigint", "numeric", "timestamp with time zone", "date", "jsonb"] as const satisfies readonly SqlScalarType[];
/** Every form of a type: each scalar, rows of names that look like a scalar or a range, the ranges, and an array of each. */
const ELEMENTS: readonly PgElement[] = [...SCALARS, { rowOf: named("loans") }, { rowOf: named("loans", "exposed") }, { rowOf: named("date") }, { rowOf: named("tstzrange") }, { range: "tstzrange" }, { range: "daterange" }];
const FORMS: readonly PgType[] = [...ELEMENTS, ...ELEMENTS.map((array) => ({ array }))];

describe("the key of a function", () => {
  it("PK-008 two functions that differ in the schema, the name, or the number, order or form of the arguments have two keys", () => {
    const names = [named("a"), named("a", "exposed"), named("a", "platform_auth"), named("a_uuid"), named("b")];
    const lists: readonly (readonly PgType[])[] = [[], ...FORMS.map((one) => [one]), ...FORMS.flatMap((one) => FORMS.map((two) => [one, two]))];
    const keys = names.flatMap((name) => lists.map((args) => functionKey(name, args)));
    expect(new Set(keys).size).toBe(names.length * (1 + FORMS.length + FORMS.length ** 2));
    const schemas = ["base", "exposed", "platform_auth"] as const;
    expect(schemas.map((schema) => functionKey(named("a"), [{ rowOf: named("loans", schema) }]))).toStrictEqual(["base.a(base.loans)", "base.a(exposed.loans)", "base.a(platform_auth.loans)"]);
  });
  it("PK-008 control: the key is the schema, the name and the types as PostgreSQL writes them, and one function has one key", () => {
    const args: readonly PgType[] = ["uuid", "timestamp with time zone", { rowOf: named("loans", "exposed") }, { array: { rowOf: named("loans") } }, { range: "daterange" }, { array: "text" }];
    expect(functionKey(named("create_loan", "exposed"), args)).toBe("exposed.create_loan(uuid,timestamp with time zone,exposed.loans,base.loans[],daterange,text[])");
    expect(functionKey(named("clock"), [])).toBe("base.clock()");
    expect(functionKey(named("a"), structuredClone(args))).toBe(functionKey(named("a"), args));
  });
});

describe("madeFunction", () => {
  it("PK-009 what was made does not change, neither by a write nor when the lists it was made from change", () => {
    const name = { ...named("lend") };
    const [row, inner] = [{ ...named("loans") }, { ...named("books") }];
    const range: { range: "daterange" | "tstzrange" } = { range: "daterange" };
    const args: PgType[] = ["uuid", { rowOf: row }, { array: { rowOf: inner } }, range, { array: range }];
    const executors: PlatformRoleSlot[] = ["privileged"];
    const made = madeFunction(name, args, executors);
    args.push("text");
    executors.push("anonymous");
    for (const one of [name, row, inner]) Object.assign(one, { schema: "exposed" });
    range.range = "tstzrange";
    expect(made).toStrictEqual({
      key: "base.lend(uuid,base.loans,base.books[],daterange,daterange[])", name: named("lend"), executors: ["privileged"],
      args: ["uuid", { rowOf: named("loans") }, { array: { rowOf: named("books") } }, { range: "daterange" }, { array: { range: "daterange" } }],
    });
    const partsOf = (value: unknown): readonly object[] => (typeof value === "object" && value !== null ? [value, ...Object.values(value).flatMap(partsOf)] : []);
    expect(partsOf(made)).toHaveLength(12);
    expect(partsOf(made).filter((part) => !Object.isFrozen(part))).toStrictEqual([]);
  });
  it("PK-009 control: it holds the name, the arguments and the executors as given, in their order, with the key of the first two", () => {
    const made = madeFunction(named("lend"), ["text", { array: "uuid" }], ["privileged", "authenticated"]);
    expect(made).toStrictEqual({ key: functionKey(named("lend"), ["text", { array: "uuid" }]), name: named("lend"), args: ["text", { array: "uuid" }], executors: ["privileged", "authenticated"] });
    expect(madeFunction(named("lend"), [], []).executors).toStrictEqual([]);
  });
});

describe("the functions of the framework", () => {
  it("PK-010 nobody but the owner runs the clock and the refusal of an operation, and only a signed-in reader runs the refusal of a list", () => {
    expect([CLOCK, REFUSE_OPERATION, REFUSE_READER].map(({ executors }) => executors)).toStrictEqual([[], [], ["authenticated"]]);
    expect([CLOCK, REFUSE_OPERATION, REFUSE_READER].filter((made) => ![made, made.name, made.args, made.executors].every((part) => Object.isFrozen(part)))).toStrictEqual([]);
  });
  it("PK-010 control: their names and arguments are the ones of the book", () => {
    expect([CLOCK, REFUSE_OPERATION, REFUSE_READER].map(({ key }) => key)).toStrictEqual(["base.clock()", "base.refuse_operation(text,text,text)", "base.refuse_reader(text)"]);
    expect([CLOCK, REFUSE_OPERATION, REFUSE_READER].map(({ name }) => name)).toStrictEqual([named("clock"), named("refuse_operation"), named("refuse_reader")]);
    expect([CLOCK, REFUSE_OPERATION, REFUSE_READER].map(({ args }) => args)).toStrictEqual([[], ["text", "text", "text"], ["text"]]);
  });
});

describe("idOf", () => {
  it("PK-011 checks nothing: a text that is no id comes back too", () => {
    expect([idOf("role", ""), idOf("event", "not an id")]).toStrictEqual(["", "not an id"]);
  });
  it("PK-011 control: an id comes back unchanged", () => {
    expect(idOf("role", "librarian")).toBe("librarian");
  });
});
