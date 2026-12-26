import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compareDecimal, evaluate, holds, mapPaths, runCaseKit, SEMANTIC_CASES, toGuardData } from "@kaninabe/expr";
import type { Expr, ExprBackend, SemanticCase, Truth, Value } from "@kaninabe/expr";
import { exprOf, typed } from "./library.ts";
import { envOf, readGuard } from "./guard-reader.ts";

// A-08c, arch/v3/interfaces.md 6: what an expression means (XP-014 to XP-016), and its form at run time (XP-017, XP-018).

const truthOf = (source: string, values: Readonly<Record<string, Value>>): Truth => evaluate(typed(source, "formal"), (key) => values[key]);
const reference: ExprBackend = { id: "reference", decide: (c) => evaluate(exprOf(c), (key) => c.valuation[key]) };

describe("XP-014 the meaning of an expression", () => {
  it("XP-014 every case has the answer that is written by hand", async () => {
    expect(await runCaseKit(reference, SEMANTIC_CASES)).toStrictEqual({ ran: SEMANTIC_CASES.length, failed: [] });
  });

  it("XP-014 unknown grants nothing, also under a `not`, and `holds` is true for true only", () => {
    const late = typed("pages > 1");
    expect([{ pages: 2 }, { pages: 1 }, { pages: null }, {}].map((values: Readonly<Record<string, Value>>) => holds(late, (key) => values[key]))).toStrictEqual([true, false, false, false]);
    expect(holds(typed("not (pages > 1)"), () => null)).toBe(false);
    const unread = [["not (pages > 1)", "pages"], ["pages > loan.pages", "loan.pages"], ["pages not in [1]", "pages"], ["not (readers contains actor.id)", "readers"], ["not (readers contains actor.id)", "actor.id"], ["shelf is null", "shelf"], ["pages > 1 and shelf == actor.id", "shelf"], ["pages > 1 or shelf == actor.id", "shelf"], ["pages > 1 and shelf == actor.id", "pages"], ["pages > 1 or shelf == actor.id", "pages"]] as const;
    for (const [source, key] of unread) expect(() => holds(typed(source, "formal"), (asked) => { if (asked === key) throw new Error("no read"); return null; })).toThrow(new Error("no read"));
    expect(["1", "2, 1", "5, 4, 3, 2, 1"].map((list) => { const keys: string[] = []; return [evaluate(typed(`pages not in [${list}]`), (key) => { keys.push(key); return 1; }), ...keys]; })).toStrictEqual([["false", "pages"], ["false", "pages"], ["false", "pages"]]);
  });

  it("XP-014 a list that was made empty by hand decides nothing, also under a `not`", () => {
    const empty = (source: string): Expr<string> => {
      const expr = typed(source);
      const drop = (node: Expr<string>["ast"]): Expr<string>["ast"] => {
        if (node.kind === "not") return { kind: "not", operand: drop(node.operand) };
        return node.kind === "in" ? { ...node, values: [] } : node;
      };
      return { ...expr, ast: drop(mapPaths(expr.ast, (path) => path)) };
    };
    expect(["pages in [1]", "pages not in [1]"].map((source) => evaluate(empty(source), () => { throw new Error("no read"); }))).toStrictEqual(["unknown", "unknown"]);
  });

  it("XP-014 a long chain has an answer", () => {
    const chain = typed(Array.from({ length: 700 }, () => "pages > 1").join(" and "));
    expect(evaluate(chain, () => 2)).toBe("true");
  });

  it("XP-014 control: the opposite of a condition holds where the condition is false", () => expect(holds(typed("not (pages > 1)"), () => 1)).toBe(true));
});

describe("XP-015 a value that is not of the kind of its path decides nothing", () => {
  const ID = "00000000-0000-4000-8000-000000000001";
  const ORDERS = ["<", "<=", ">", ">="];
  it.each<readonly [string, string, string, Value, string | null, readonly string[], readonly Value[]]>([
    ["integer", "pages", "loan.pages", 1, "1", ORDERS, [1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, "2", true, ["2"]]],
    ["decimal", "price", "loan.fee", "1", "1.5", ORDERS, [1.5, 2 ** 53, -0.5, "1e3", "01", "-0", " 2", "2.", "1".repeat(32), "", true]],
    ["datetime", "due_at", "loan.ended_at", "2027-01-01T00:00:00Z", null, ORDERS, ["", "2027-01-01", "2027-01-01T00:00:00", "2027-01-01T00:00:00z", "2027-01-01T00:00:00Z\n", "2027-01-01T00:00:00+0900", "2027-01-01T00:00:00+09:60", "2027-01-01T00:60:00Z", "2027-13-01T00:00:00Z", "2027-01-01T00:00:00-16:00", "2027-01-01T00:00:00,5Z", "12027-01-01T00:00:00Z", " 2027-01-01T00:00:00Z", "2027-01-01T00:00:00.Z", "2027-01-01T00:00:00+09", "2027-01-01T00:00:00+9:00", "2027-01-01T00:00:00+09:00:00", 0]],
    ["date", "printed_on", "loan.printed_on", "2027-01-01", null, ORDERS, ["2027-02-29", "2027-1-1", "0000-01-01", "2027-01-01T00:00:00Z", "2027-01-01\n", "12027-01-01", " 2027-01-01", "", 20270101]],
    ["text", "title", "loan.note", "x", "'x'", ORDERS, ["\0", "a\uD800", "\uDC00", 1, true, ["a"]]],
    ["enum", "state", "loan.state", "lost", "lost", [], ["stolen", "Lost", "", 1, true]],
    ["boolean", "is_rare", "loan.is_late", true, "true", [], ["false", "true", 0, 1, ""]],
    ["ref", "shelf", "actor.id", ID, null, [], ["", "a", "00000000-0000-4000-8000-00000000000A", "x00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000001x", "00000000-00004000--8000-000000000001", "00000000000040008000000000000001", 1]],
  ])("XP-015 %s, on the left, on the right, on both sides, and beside a literal", (_kind, left, right, good, literal, orders, wrong) => {
    const alone = literal === null ? [] : [`${left} in [${literal}]`, `${left} not in [${literal}]`, ...["==", "!=", ...orders].map((op) => `${left} ${op} ${literal}`)];
    const answers = (value: Value): readonly Truth[] => ["==", "!=", ...orders].map((op) => typed(`${left} ${op} ${right}`))
      .flatMap((expr) => [[value, good], [good, value], [value, value]].map(([a, b]) => evaluate(expr, (key) => (key === left ? a : b)))).concat(alone.map((source) => evaluate(typed(source), () => value)));
    expect(wrong.filter((value) => answers(value).some((answer) => answer !== "unknown"))).toStrictEqual([]);
    expect(answers(good)).not.toContain("unknown");
  });

  it("XP-015 a set decides nothing when it, one value of it or the reference is no reference", () => {
    const cases: readonly (readonly [Value, Value])[] = [[ID, ID], [[ID, "x"], ID], [["x"], "x"], [[ID], "x"], [[ID], [ID]], [5, ID], [`${ID} ${ID}`, ID], ["", ID], [[], ID.replace(/1$/u, "A")], ...[0, 1, 2, 3, 4].flatMap((bad) => [ID, ID.replace(/1$/u, "2")].map((ref): readonly [Value, Value] => [[0, 1, 2, 3, 4].map((at) => (at === bad ? ID.replace(/1$/u, "A") : ID)), ref]))];
    expect(cases.map(([readers, actor]) => truthOf("readers contains actor.id", { readers, "actor.id": actor }))).toStrictEqual(cases.map(() => "unknown"));
  });

  it("XP-015 a list in a list is no set, whatever its text is", () => {
    const nested = Reflect.apply(evaluate, undefined, [typed("not (readers contains actor.id)"), (key: string) => (key === "readers" ? [[ID]] : ID)]);
    const holed = Reflect.apply(evaluate, undefined, [typed("readers contains actor.id"), (key: string) => (key === "readers" ? [ID, null] : ID)]);
    expect([nested, holed]).toStrictEqual(["unknown", "unknown"]);
  });

  it("XP-015 an integer is a whole number also where it is compared with a decimal", () => {
    expect(["price > loan.pages", "price != loan.pages"].map((source) => truthOf(source, { price: "3", "loan.pages": "2.5" }))).toStrictEqual(["unknown", "unknown"]);
    expect(["pages > 1.5", "pages != 1", "pages in [1.0, 2.5]", "pages < loan.fee"].map((source) => evaluate(typed(source), (key) => (key === "pages" ? "2.5" : "3")))).toStrictEqual(["unknown", "unknown", "unknown", "unknown"]);
    expect(truthOf("pages < loan.fee", { pages: 2, "loan.fee": 3 })).toBe("true");
  });

  it("XP-015 a null test asks only whether a value is there, so a value of another kind, an empty one and zero are not null", () => {
    expect(["zz", "", 0, false, []].map((value) => evaluate(typed("pages is null", "formal"), () => value))).toStrictEqual(["false", "false", "false", "false", "false"]);
    expect([null, undefined].map((value) => evaluate(typed("readers is null", "formal"), () => value))).toStrictEqual(["true", "true"]);
  });

  it("XP-015 control: a value of the kind decides, also where it is written in another way", () => {
    expect([[2 ** 53 - 1], [-3]].map(([pages]) => truthOf("pages != 1", { pages }))).toStrictEqual(["true", "true"]);
    expect([1, "1", "1.0"].map((price) => truthOf("price != 1", { price }))).toStrictEqual(["false", "false", "false"]);
    expect([0, -0].map((pages) => truthOf("pages == 0", { pages }))).toStrictEqual(["true", "true"]);
    expect([1, 2, 3, 4, 5, 6, 7].map((at) => [truthOf("pages in [5, 1, 17, 6, 2, 4]", { pages: at }), truthOf("readers contains actor.id", { readers: [5, 1, 6, 1, 2, 4].map((one) => `${ID.slice(0, -1)}${String(one)}`), "actor.id": `${ID.slice(0, -1)}${String(at)}` })])).toStrictEqual(["true", "true", "false", "true", "true", "true", "false"].map((answer) => [answer, answer]));
    expect(truthOf("title > loan.note", { title: "\u{1F600}", "loan.note": "\uFF5E" })).toBe("true");
    expect(truthOf("pages > 100.5", { pages: 101 })).toBe("true");
    expect(truthOf("shelf == actor.id", { shelf: "3f2a9c1e-7b4d-4e8a-9c3f-a1b2c3d4e5f6", "actor.id": "3f2a9c1e-7b4d-4e8a-9c3f-a1b2c3d4e5f6" })).toBe("true");
    expect(truthOf("due_at == loan.ended_at", { due_at: "2026-12-31T00:00:00-15:59", "loan.ended_at": "2026-12-31T15:59:00Z" })).toBe("true");
    expect(truthOf("printed_on != loan.printed_on", { printed_on: "2028-02-29", "loan.printed_on": "2027-01-01" })).toBe("true");
    expect(truthOf("title != 'x'", { title: "\t\u{1F4D6}" })).toBe("true");
    expect([true, false].map((value) => truthOf("is_rare != true", { is_rare: value }))).toStrictEqual(["false", "true"]);
  });

  it("XP-015 the run time reads a datetime with a copy of `instant.ts` that differs in no byte", () => {
    const [here, there] = ["../instant.ts", "../../../../packages/runtime/src/engine/instant.ts"].map((file) => readFileSync(new URL(file, import.meta.url), "hex"));
    expect(there).toBe(here);
  });
});

describe("XP-016 the order of two decimals", () => {
  const ORDER = [`-${"9".repeat(31)}.5`, "-10", "-9.5", "-1.25", "-1.2", "-0.1", "0", `0.${"0".repeat(29)}1`, "0.1", "1", "1.05", "1.5", "9.5", "10", `${"9".repeat(31)}.${"9".repeat(30)}`];

  it("XP-016 is exact for every pair of this list", () => {
    expect(ORDER.flatMap((a, i) => ORDER.filter((b, j) => compareDecimal(a, b) !== Math.sign(i - j)).map((b) => `${a} ${b}`))).toStrictEqual([]);
    for (const [a, b] of [["1", "x"], ["1e3", "1"], ["9,5", "1"]] as const) expect(() => compareDecimal(a, b)).toThrow(/^compareDecimal: not a decimal text$/u);
  });

  it("XP-016 control: zeros at the end are no difference", () => expect([["1", "1.0"], ["-1.50", "-1.5"], ["0", "0.00"]].map(([a = "", b = ""]) => compareDecimal(a, b))).toStrictEqual([0, 0, 0]));
});

describe("XP-017 guard data", () => {
  it("XP-017 each node has its data, and `as` stands where the run time must not compare as text or number", () => {
    expect(toGuardData(typed("pages > 1 or not (readers contains actor.id)"))).toStrictEqual({
      kind: "or",
      left: { kind: "compare", path: "pages", op: ">", rhs: { kind: "literal", value: 1 } },
      right: { kind: "not", operand: { kind: "contains", path: "readers", ref: "actor.id" } },
    });
    expect(toGuardData(typed("price >= 10 and due_at < now"))).toStrictEqual({
      kind: "and",
      left: { kind: "compare", path: "price", op: ">=", rhs: { kind: "literal", value: "10" }, as: "decimal" },
      right: { kind: "compare", path: "due_at", op: "<", rhs: { kind: "path", path: "now" }, as: "datetime" },
    });
    expect(["price in [1, 2]", "pages in [2.5, 1]", "pages in [1, 2.50]"].map((source) => toGuardData(typed(source))))
      .toStrictEqual([["price", "1", "2"], ["pages", "2.5", "1"], ["pages", "1", "2.50"]].map(([path, ...values]) => ({ kind: "in", path, values, as: "decimal" })));
    expect(toGuardData(typed("pages == loan.fee"))).toStrictEqual({ kind: "compare", path: "pages", op: "==", rhs: { kind: "path", path: "loan.fee" }, as: "decimal" });
    expect(toGuardData(typed("price == loan.pages"))).toMatchObject({ as: "decimal" });
    expect(toGuardData(typed("is_rare == true"))).toStrictEqual({ kind: "compare", path: "is_rare", op: "==", rhs: { kind: "literal", value: "true" } });
  });

  it("XP-017 an expression of a position that never runs, and a null test, have none", () => {
    for (const position of ["query_filter", "index_where", "formal"] as const) expect(() => toGuardData(typed("pages == 1", position))).toThrow(new Error(`toGuardData: an expression at \`${position}\` is never evaluated at run time`));
    expect(() => toGuardData({ ...typed("shelf is null", "formal"), position: "guard" })).toThrow("a null test has no run-time form");
  });

  it("XP-017 control: an integer, a list of words and a date carry no `as`", () => {
    expect(["state in [lost, on_loan]", "pages in [1, 2, 3, 4, 5]"].map((source) => toGuardData(typed(source)))).toStrictEqual([{ kind: "in", path: "state", values: ["lost", "on_loan"] }, { kind: "in", path: "pages", values: [1, 2, 3, 4, 5] }]);
    for (const position of ["when", "reads_when", "binding", "precondition"] as const) expect(toGuardData(typed("printed_on == loan.printed_on", position))).not.toHaveProperty("as");
  });
});

describe("XP-018 guard data means what the expression means", () => {
  const atRunTime = SEMANTIC_CASES.filter(({ position }) => position !== "formal");
  const backend = (change: (c: SemanticCase) => SemanticCase): ExprBackend => ({ id: "guard-data", decide: (c) => readGuard(toGuardData(exprOf(change(c))), envOf(c)) });

  it("XP-018 a reader that knows the words of the contract only has the answer of every case that can run", async () => {
    expect(await runCaseKit(backend((c) => c), atRunTime)).toStrictEqual({ ran: atRunTime.length, failed: [] });
    expect(atRunTime.length).toBeGreaterThan(300);
  });

  it("XP-018 control: the same reader over the data of another operator has other answers", async () => {
    const { failed } = await runCaseKit(backend((c) => ({ ...c, source: c.source.replace("==", "!=") })), atRunTime);
    expect(failed.length).toBeGreaterThan(50);
  });
});
