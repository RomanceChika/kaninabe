import { describe, expect, it } from "vitest";
import * as expr from "@kaninabe/expr";
import { runCaseKit, SEMANTIC_CASES, typeExpr } from "@kaninabe/expr";
import type { ExprBackend, SemanticCase, Truth } from "@kaninabe/expr";
import { exprOf } from "./library.ts";

// A-08c, arch/v3/interfaces.md 6: the cases that every back end passes (XP-019), and the kit that runs them (XP-020).

const isFrozen = (value: unknown): boolean => typeof value !== "object" || value === null || (Object.isFrozen(value) && Object.values(value).every(isFrozen));
const idsOf = (pattern: RegExp): readonly string[] => SEMANTIC_CASES.map(({ id }) => id).filter((id) => pattern.test(id));

describe("XP-019 the cases", () => {
  it("XP-019 every operator is there for every kind that has it, with a value below, equal and above, null, none and a wrong one", () => {
    const ordered = ["integer", "decimal", "datetime", "date", "text"].flatMap((kind) => ["eq", "ne", "lt", "le", "gt", "ge"].map((op) => `${kind}.${op}`));
    const equal = ["enum", "boolean", "ref"].flatMap((kind) => ["eq", "ne"].map((op) => `${kind}.${op}`));
    const cells = ["below", "equal", "above", "null", "missing", "wrong"];
    const byPath = [...ordered, ...equal].flatMap((one) => [...cells, "right_null", "right_missing", "right_wrong", "both_null", "both_missing", "null_and_missing"].map((cell) => `compare.${one}.path.${cell}`));
    const byLiteral = [...ordered, ...equal].filter((one) => !/^(?:datetime|date|ref)\./u.test(one)).flatMap((one) => cells.map((cell) => `compare.${one}.literal.${cell}`));
    expect(idsOf(/^compare\./u).toSorted()).toStrictEqual([...byPath, ...byLiteral].toSorted());
  });

  it("XP-019 every other node is there, for every kind that has it", () => {
    const lists = ["integer", "decimal", "text", "enum", "boolean"].flatMap((kind) => ["first", "last", "none", "null", "missing", "wrong"].flatMap((cell) => [`in.${kind}.${cell}`, `not_in.${kind}.${cell}`]));
    expect(idsOf(/^(?:not_)?in\./u).toSorted()).toStrictEqual(lists.toSorted());
    const nulls = ["integer", "decimal", "datetime", "date", "text", "enum", "boolean", "ref", "ref_set"].flatMap((kind) => ["value", "null", "missing"].flatMap((cell) => [`null.${kind}.${cell}`, `not_null.${kind}.${cell}`]));
    expect(idsOf(/^(?:not_)?null\./u).toSorted()).toStrictEqual(nulls.toSorted());
    const sets = ["held", "other", "empty", "null", "missing", "ref_null", "ref_missing", "empty_and_ref_null", "both_null", "set_wrong", "ref_wrong"].flatMap((cell) => [`contains.${cell}`, `not_contains.${cell}`]);
    expect(idsOf(/^(?:not_)?contains\./u).toSorted()).toStrictEqual(sets.toSorted());
    const truths = ["true", "false", "unknown"];
    const joined = truths.flatMap((a) => truths.flatMap((b) => [`and.${a}.${b}`, `or.${a}.${b}`]));
    expect(idsOf(/^(?:and|or|not)\.(?:true|false|unknown)/u).toSorted()).toStrictEqual([...joined, ...truths.map((a) => `not.${a}`)].toSorted());
  });

  it("XP-019 the ids are unique, each source has a type, and nobody can change a case", () => {
    expect(new Set(SEMANTIC_CASES.map(({ id }) => id)).size).toBe(SEMANTIC_CASES.length);
    expect(SEMANTIC_CASES.map((c) => exprOf(c).source)).toStrictEqual(SEMANTIC_CASES.map(({ source }) => source));
    expect(isFrozen(SEMANTIC_CASES)).toBe(true);
  });

  it("XP-019 a case that a typed store cannot hold says so, and its answer is unknown", () => {
    const wrong = SEMANTIC_CASES.filter(({ wellTyped }) => !wellTyped);
    expect(wrong.filter(({ expected }) => expected !== "unknown")).toStrictEqual([]);
    expect(wrong.map(({ id }) => id).toSorted()).toStrictEqual(idsOf(/wrong$|^datetime\.none\./u).toSorted());
  });

  it("XP-019 a row holds what its id says", () => {
    const held = (pattern: RegExp, key: string): readonly unknown[] => SEMANTIC_CASES.filter(({ id }) => pattern.test(id)).map(({ valuation }) => valuation[key] ?? null);
    expect([...held(/\.wrong$/u, "x.v"), ...held(/right_wrong$/u, "y.v"), ...held(/ref_wrong$/u, "y.v"), ...held(/set_wrong$/u, "x.set")]).not.toContain(null);
    expect(new Set([...held(/\.path\.(?:both|null_and)_/u, "x.v"), ...held(/\.path\.(?:both|null_and)_/u, "y.v")])).toStrictEqual(new Set([null]));
    expect(SEMANTIC_CASES.filter(({ id, valuation }) => /^compare\.(?:decimal|datetime)\..*\.path\.equal$/u.test(id) && valuation["x.v"] === valuation["y.v"])).toStrictEqual([]);
    expect(held(/^datetime\.none\./u, "x.v")).toStrictEqual([
      "2026-12-31T23:59:60Z", "2026-12-31T24:00:00Z", "0000-12-31T00:00:00Z", "2026-12-31T00:00:00.0000001Z", "2026-12-31T00:00:00", "2026-12-31 00:00:00Z", "2026-12-31T00:00:00+16:00", "2100-02-29T00:00:00Z", "2026-12-31",
    ]);
  });

  it("XP-019 a null is written, and a missing value is not there", () => {
    const keyOf = (id: string): string => (/(?:right|ref|and)_(?:null|missing)$/u.test(id) ? "y.v" : `x.${id.includes("contains.") ? "set" : "v"}`);
    expect(SEMANTIC_CASES.filter(({ id, valuation }) => (/[._]null$/u.test(id) && valuation[keyOf(id)] !== null) || (/[._]missing$/u.test(id) && keyOf(id) in valuation))).toStrictEqual([]);
    expect(SEMANTIC_CASES.filter(({ id }) => /contains\.empty$/u.test(id)).map(({ valuation }) => valuation["x.set"])).toStrictEqual([[], []]);
  });

  // Each of these back ends has one mistake that is easily made. The named rows are there to find it.
  const plain = (a: number | string, b: number | string): number => Number(a > b) - Number(a < b);
  const OPS: Readonly<Record<string, (rank: number) => boolean>> = { "==": (r) => r === 0, "!=": (r) => r !== 0, "<": (r) => r < 0, ">": (r) => r > 0 };
  it.each<readonly [string, string, (a: string, b: string) => number, readonly string[]]>([
    ["the order of JavaScript", "text", plain, ["text.code_point_order"]],
    ["one form of a letter", "text", (a, b) => Buffer.compare(Buffer.from(a.normalize()), Buffer.from(b.normalize())), ["text.no_normal_form"]],
    ["a text without its blanks", "text", (a, b) => Buffer.compare(Buffer.from(a.trim()), Buffer.from(b.trim())), ["text.prefix_is_below"]],
    ["a text as a number", "text", (a, b) => (Number.isNaN(Number(a)) ? Buffer.compare(Buffer.from(a), Buffer.from(b)) : Number(a) - Number(b)), ["text.digits_are_text"]],
    ["a decimal as a number of JavaScript", "decimal", (a, b) => plain(Number(a), Number(b)), ["decimal.beyond_a_double"]],
    ["a decimal as a text", "decimal", plain, ["decimal.negative", "decimal.with_an_integer"]],
    ["a date-time as a text", "datetime", plain, ["datetime.zeros_of_a_fraction", "datetime.widest_offset", "datetime.offset_behind", "datetime.offset_behind_half", "datetime.before_1970"]],
    ["a date-time in milliseconds", "datetime", (a, b) => plain(Date.parse(a), Date.parse(b)), ["datetime.microsecond"]],
  ])("XP-019 finds %s", (_name, kind, order, missed) => {
    const wrong = SEMANTIC_CASES.filter(({ id, types, wellTyped, valuation }) => wellTyped && !id.startsWith("compare.") && types["y.v"]?.kind === kind && valuation["x.v"] !== undefined)
      .filter(({ source, valuation, expected }) => String(OPS[source.split(" ")[1] ?? ""]?.(order(String(valuation["x.v"]), String(valuation["y.v"])))) !== expected);
    expect(wrong.map(({ id }) => id).toSorted()).toStrictEqual(missed.toSorted());
  });

  it("XP-019 the named rows that no back end above gets wrong are there too", () => {
    const ids = new Set(SEMANTIC_CASES.map(({ id }) => id));
    const named = ["text.empty_is_a_value", "text.like_a_date_time", "decimal.over_an_integer", "integer.zero", "integer.decimal_literal", "integer.in_mixed.first", "integer.in_mixed.other", "integer.in_with_a_decimal", "decimal.in_mixed.last", "or.around_and", "and.around_or", "not.around_or", "datetime.last_of_a_second", "datetime.leap_day", "datetime.first_year"];
    expect(named.filter((id) => !ids.has(id))).toStrictEqual([]);
  });

  it("XP-019 finds a set that is asked with `= any`", () => {
    const wrong = SEMANTIC_CASES.filter(({ id }) => /^contains\./u.test(id)).filter(({ valuation: { "x.set": set, "y.v": ref }, expected }) => {
      const said = Array.isArray(set) && (set.length === 0 || typeof ref === "string") ? String(set.some((one) => one === ref)) : "unknown";
      return said !== expected;
    });
    expect(wrong.map(({ id }) => id)).toStrictEqual(["contains.empty_and_ref_null"]);
  });

  it("XP-019 control: each answer is given by some case, and a value of its kind is well typed", () => {
    expect(new Set(SEMANTIC_CASES.map(({ expected }) => expected))).toStrictEqual(new Set(["true", "false", "unknown"]));
    expect(SEMANTIC_CASES.filter(({ id, wellTyped }) => id.endsWith(".equal") && !wellTyped)).toStrictEqual([]);
  });

  it("XP-019 control: a source of a case with other types has a problem", () => {
    const [first] = SEMANTIC_CASES;
    expect(first && typeExpr(first.source, { resolve: () => ({ ok: true, type: { kind: "ref_set", nullable: true, resolved: "" } }) }, first.position).ok).toBe(false);
  });
});

describe("XP-020 the kit", () => {
  const always = (decide: ExprBackend["decide"]): ExprBackend => ({ id: "sql", decide });
  const some = SEMANTIC_CASES.filter(({ id }) => ["not.true", "not.false", "not.unknown"].includes(id));

  it("XP-020 every case is asked, and each wrong answer is named in the order of the cases", async () => {
    const slow = async ({ id }: SemanticCase): Promise<Truth> => {
      if (id === "not.true") await new Promise((done) => { setTimeout(done, 5); });
      return "true";
    };
    expect(await runCaseKit(always(slow), some)).toStrictEqual({ ran: 3, failed: [{ id: "not.true", got: "true", expected: "false" }, { id: "not.unknown", got: "true", expected: "unknown" }] });
  });

  it("XP-020 one case is asked at a time", async () => {
    const seen: string[] = [];
    await runCaseKit(always(async ({ id, expected }) => {
      seen.push(id);
      await Promise.resolve();
      seen.push("answered");
      return expected;
    }), some);
    expect(seen).toStrictEqual(some.flatMap(({ id }) => [id, "answered"]));
  });

  it("XP-020 `unknown` in the place of another answer is wrong too", async () => {
    expect((await runCaseKit(always(() => "unknown"), some)).failed.map(({ id }) => id)).toStrictEqual(["not.true", "not.false"]);
  });

  it("XP-020 a back end that throws is no back end that passed", async () => {
    await expect(runCaseKit(always(() => { throw new Error("no server"); }), some)).rejects.toThrow("no server");
    await expect(runCaseKit(always(() => Promise.reject(new Error("no answer"))), some)).rejects.toThrow("no answer");
  });

  it("XP-020 control: the right answers leave nothing, and no case is no failure", async () => {
    expect(await runCaseKit(always(({ expected }) => expected), some)).toStrictEqual({ ran: 3, failed: [] });
    expect(await runCaseKit(always(() => "true"), [])).toStrictEqual({ ran: 0, failed: [] });
  });
});

describe("XP-021 the entry point", () => {
  it("XP-021 exports these values and no other", () => {
    expect(Object.keys(expr).toSorted()).toStrictEqual(["POSITIONS", "SEMANTIC_CASES", "compareDecimal", "decimalText", "evaluate", "holds", "mapPaths", "parseExpr", "pathsOf", "printExpr", "runCaseKit", "toGuardData", "typeExpr", "wholeNumber"]);
  });

  it("XP-021 control: the cases that are made from a seed are not there yet", () => expect(expr).not.toHaveProperty("seededCases"));
});
