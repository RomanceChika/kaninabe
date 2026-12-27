import type { SqlScalarType } from "@kaninabe/contract/plan";
import { fixedNumber, typedValue } from "@kaninabe/plan";
import { describe, expect, it } from "vitest";

const MOST = Number.MAX_SAFE_INTEGER;
const ID = "00000000-0000-4000-8000-00000000000a";
type Raw = string | number | boolean;

/** A bad value at the start, in the middle and at the end of a list and of an object, as a key, and further in. */
const everywhere = (bad: string): readonly string[] =>
  [`[${bad},1,2]`, `[1,${bad},2]`, `[1,2,${bad}]`, `{"a":${bad},"b":1,"c":2}`, `{"a":1,"b":${bad},"c":2}`, `{"a":1,"b":2,"c":${bad}}`, `[[${bad}]]`, `[[[${bad}]]]`, `{"a":{"b":[{"c":${bad}}]}}`];
const NUL = "\"\\u0000\"";

/** Values that belong to the type, and values that look like it and do not. */
const FORMS: Readonly<Record<SqlScalarType, { readonly good: readonly Raw[]; readonly bad: readonly Raw[] }>> = {
  boolean: { good: [true, false], bad: ["true", "false", "", "t", 0, 1] },
  integer: { good: [0, 1, -1, 2_147_483_647, -2_147_483_648], bad: [2_147_483_648, -2_147_483_649, MOST, 0.5, -0, NaN, Infinity, -Infinity, "0", "1", "", true] },
  bigint: { good: [0, 1, -1, 2_147_483_648, MOST, -MOST], bad: [MOST + 1, -MOST - 1, 0.5, -0, NaN, Infinity, 1e300, "0", "1", "", false] },
  numeric: {
    good: ["0", "1", "-1", "0.5", "-0.5", "1.50", "9".repeat(31), `0.${"9".repeat(30)}`],
    bad: ["", "-0", "+1", "01", "1.", ".5", "1e3", "NaN", "Infinity", " 1", "1 ", "1\n", "１", "9".repeat(32), `0.${"9".repeat(31)}`, "1;", 0, 1, 1.5, true],
  },
  uuid: { good: [ID, ID.replace("-4", "-7"), ID.replace("-8", "-0"), "ffffffff-ffff-ffff-ffff-ffffffffffff"], bad: ["", "1", ID.toUpperCase(), `{${ID}}`, ID.replaceAll("-", ""), `${ID} `, `${ID}\n`, ` ${ID}`, ID.replace("a", "g"), `${ID}a`, 1, true] },
  text: { good: ["", "a", "貸出", "😀", "it's", "\\", "\n", "e\u0301", "$$"], bad: ["\0", "a\0b", "\ud83d", "a\ude00", "\ude00\ud83d", 1, true] },
  "timestamp with time zone": {
    good: ["2027-01-01T00:00:00Z", "2027-01-01T00:00:00.123456Z", "2028-02-29T23:59:59+09:00", "0001-01-01T00:00:00Z", "0001-01-01T09:00:00+09:00", "9999-12-31T23:59:59.999999Z", "9999-12-31T14:59:59-09:00"],
    bad: ["", "now", "infinity", "2027-01-01", "2027-01-01 00:00:00Z", "2027-01-01T00:00:00", "2027-02-29T00:00:00Z", "2027-01-01T24:00:00Z", "2027-01-01T00:00:60Z", "2027-01-01T00:00:00.1234567Z",
      "2027-01-01T00:00:00+16:00", "0000-01-01T00:00:00Z", "0001-01-01T08:59:59.999999+09:00", "9999-12-31T15:00:00-09:00", "2027-01-01T00:00:00Z\n", 0, true],
  },
  date: { good: ["2027-01-01", "2028-02-29", "0001-01-01", "9999-12-31"], bad: ["", "today", "infinity", "2027-02-29", "2027-13-01", "2027-1-1", "20270101", "0000-01-01", "10000-01-01", "2027-01-01T00:00:00Z", "2027-01-01\n", " 2027-01-01", 0, true] },
  jsonb: {
    good: ["{}", "[]", "null", "0", "true", "\"\"", "{\"a\":[1,{\"b\":null}],\"c\":\"貸出\"}", "{\"__proto__\":1}", "\"\\\\u0000\"", "0.1", "1e-7", "\"\\u0001\"", "9007199254740991", "-9007199254740991", ...everywhere("9007199254740991"), `${"[{\"a\":".repeat(31)}[[]]${"}]".repeat(31)}`, `${"{\"a\":".repeat(63)}{}${"}".repeat(63)}`, `${"[".repeat(64)}${"]".repeat(64)}`],
    bad: ["", "{", "a", "'a'", " {}", "{} ", "{ }", "[1, 2]", "{\"a\":1,\"a\":2}", "{\"a\":1,\"\\u0061\":2}", "1.0", "0.0000001", "1e-07", "1E-7", "1e400", "-0", "9007199254740992", "9007199254740993", "36028797018963970", "[12345678901234567000]", "{\"a\":-36028797018963970}", `${"[".repeat(65)}${"]".repeat(65)}`, "{\"b\":1,\"1\":2}", "undefined", "NaN", "\"\\u0000\"", "[\"a\\u0000\"]", "{\"\\u0000\":1}",
      "{\"a\":{\"b\":\"\\ud83d\"}}", "\"\ud83d\"", "[".repeat(100_000), `${"{\"a\":".repeat(64)}{}${"}".repeat(64)}`,
      ...everywhere(NUL), ...everywhere("9007199254740992"), ...everywhere("\"\\ud83d\""), ...everywhere("\"\\ude00\""), ...everywhere("\"\\ude00\\ud83d\""), "{\"\\ud83d\":1}", "{\"a\":{\"\\ude00\":1}}", `${"[{\"a\":".repeat(32)}[]${"}]".repeat(32)}`, `{"a":{${NUL}:1}}`, `[1,{"a":1,"b":2,${NUL}:3}]`, `{"a":1,${NUL}:2,"b":3}`, 0, true],
  },
};
const SCALARS = ["uuid", "text", "boolean", "integer", "bigint", "numeric", "timestamp with time zone", "date", "jsonb"] as const satisfies readonly SqlScalarType[];
const TYPES = SCALARS.map((type) => [type, FORMS[type]] as const);

describe("typedValue", () => {
  it("covers every type", () => {
    expect(SCALARS).toStrictEqual(Object.keys(FORMS).sort((a, b) => SCALARS.findIndex((type) => type === a) - SCALARS.findIndex((type) => type === b)));
  });
  it.each(TYPES)("PK-006 the bad values of %s", (type, { bad }) => {
    expect(bad.filter((value) => typedValue(type, value) !== null)).toStrictEqual([]);
  });
  it("PK-006 a value that is not of the type is null, and no value is turned into one of the type", () => {
    // Every type against the values of every other. `text` takes the texts of all of them, so it is asked for the rest below; what `jsonb` shares with a number is written here.
    const taken = TYPES.flatMap(([type]) => TYPES.flatMap(([from, { good }]) => (from === type || type === "text" ? [] : good.filter((value) => typedValue(type, value) !== null).map((value) => `${type} takes ${from} ${String(value).slice(0, 5)}`))));
    expect([...new Set(taken)].sort()).toStrictEqual([
      "bigint takes integer -1", "bigint takes integer -2147", "bigint takes integer 0", "bigint takes integer 1", "bigint takes integer 21474",
      "integer takes bigint -1", "integer takes bigint 0", "integer takes bigint 1",
      "jsonb takes numeric -0.5", "jsonb takes numeric -1", "jsonb takes numeric 0", "jsonb takes numeric 0.5", "jsonb takes numeric 1", "numeric takes jsonb 0", "numeric takes jsonb 0.1", "numeric takes jsonb 90071", "numeric takes jsonb -9007",
    ].sort());
    const rest = TYPES.flatMap(([, { good }]) => good.filter((value) => typeof value !== "string"));
    expect(rest.filter((value) => typedValue("text", value) !== null)).toStrictEqual([]);
  });
  it("PK-006 control: a value of the type comes back with the type and unchanged", () => {
    const made = TYPES.map(([type, { good }]) => good.map((value) => typedValue(type, value)));
    expect(made).toStrictEqual(TYPES.map(([type, { good }]) => good.map((value) => ({ type, value }))));
  });
});

describe("fixedNumber", () => {
  it("PK-007 throws for a number that JavaScript has rounded or that is no whole number", () => {
    for (const value of [0.5, -0, NaN, Infinity, -Infinity, MOST + 1, -MOST - 1]) expect(() => fixedNumber(value)).toThrow(`not a whole number that JavaScript holds: ${String(value)}`);
  });
  it("PK-007 control: gives every other number back", () => {
    expect([0, 1, -1, MOST, -MOST].map(fixedNumber)).toStrictEqual([0, 1, -1, MOST, -MOST]);
  });
});
