import { describe, expect, it } from "vitest";
import { decimalText, mapPaths, parseExpr, printExpr, wholeNumber } from "@kaninabe/expr";
import type { Node, RawPath } from "@kaninabe/expr";

// A-08c, arch/v3/interfaces.md 6: the text of an expression and its one tree (XP-001 to XP-008).

const treeOf = (source: string): Node<RawPath> => {
  const result = parseExpr(source);
  if (!result.ok) throw new Error(`${source}: ${result.error.message}`);
  return result.ast;
};
/** The tree without its spans. A path is its text. */
const plain = (source: string): unknown => JSON.parse(JSON.stringify(mapPaths(treeOf(source), ({ segments }) => segments.join(".")), (key, value: unknown) => (key === "span" ? undefined : value)));
const refusalOf = (source: string): readonly [message: string, offset: number, length: number] | null => {
  const result = parseExpr(source);
  return result.ok ? null : [result.error.message, result.error.span.offset, result.error.span.length];
};
const whole = (value: number) => ({ kind: "number", value });
const compare = (path: string, op: string, rhs: unknown) => ({ kind: "compare", path, op, rhs });
const A = compare("a", "==", whole(1));
const B = compare("b", "==", whole(2));
const C = compare("c", "==", whole(3));

describe("XP-001 the forms", () => {
  it("XP-001 a comparison, a list, a set and a null test have one tree each", () => {
    expect(plain("a == 1")).toStrictEqual(A);
    expect(plain("a in [1, lost]")).toStrictEqual({ kind: "in", path: "a", values: [whole(1), { kind: "symbol", value: "lost" }] });
    expect(plain("book.readers contains actor.id")).toStrictEqual({ kind: "contains", path: "book.readers", ref: "actor.id" });
    expect(plain("book.shelf is null")).toStrictEqual({ kind: "null", path: "book.shelf" });
    expect(plain("not (a == 1)")).toStrictEqual({ kind: "not", operand: A });
  });

  it.each(["==", "!=", "<", "<=", ">", ">="])("XP-001 `%s` is an operator, with and without blanks", (op) => {
    expect(plain(`a ${op} 1`)).toStrictEqual(compare("a", op, whole(1)));
    expect(plain(` \t\r\na${op}1\n `)).toStrictEqual(compare("a", op, whole(1)));
  });

  it.each<readonly [string, unknown]>([
    ["0", whole(0)],
    ["-10", whole(-10)],
    ["1.50", { kind: "decimal", text: "1.50" }],
    ["-0.5", { kind: "decimal", text: "-0.5" }],
    ["lost", { kind: "symbol", value: "lost" }],
    ["true", { kind: "symbol", value: "true" }],
    ["_x9", { kind: "symbol", value: "_x9" }],
    ["nothing", { kind: "symbol", value: "nothing" }],
    ["''", { kind: "text", value: "" }],
    ["'it''s'", { kind: "text", value: "it's" }],
    ["'a''b''c'", { kind: "text", value: "a'b'c" }],
    ["''''", { kind: "text", value: "'" }],
    ["'a and (b]\n本 \u{1F4D6}'", { kind: "text", value: "a and (b]\n本 \u{1F4D6}" }],
    ["loan.pages", { kind: "path", path: "loan.pages" }],
    ["now", { kind: "path", path: "now" }],
    ["actor", { kind: "path", path: "actor" }],
    ["actor.id", { kind: "path", path: "actor.id" }],
  ])("XP-001 the value %s", (text, rhs) => expect(plain(`a == ${text}`)).toStrictEqual(compare("a", "==", rhs)));

  it("XP-001 control: a bare word is a path on the left and after `contains`, and a symbol in a value place", () => {
    expect(plain("lost == lost")).toStrictEqual(compare("lost", "==", { kind: "symbol", value: "lost" }));
    expect(plain("lost contains lost")).toStrictEqual({ kind: "contains", path: "lost", ref: "lost" });
  });
});

describe("XP-002 the normal form", () => {
  it("XP-002 a denied list and a denied null test are a `not` around the plain one", () => {
    expect(plain("a not in [1]")).toStrictEqual({ kind: "not", operand: { kind: "in", path: "a", values: [whole(1)] } });
    expect(plain("a is not null")).toStrictEqual({ kind: "not", operand: { kind: "null", path: "a" } });
  });

  it("XP-002 a chain joins from the left, and brackets leave no node", () => {
    expect(plain("a == 1 and b == 2 and c == 3")).toStrictEqual({ kind: "and", left: { kind: "and", left: A, right: B }, right: C });
    expect(plain("a == 1 or b == 2 or c == 3")).toStrictEqual({ kind: "or", left: { kind: "or", left: A, right: B }, right: C });
    expect(plain("((a == 1))")).toStrictEqual(A);
  });

  it("XP-002 control: brackets on the right side join from the right, and let the two words mix", () => {
    expect(plain("a == 1 and (b == 2 and c == 3)")).toStrictEqual({ kind: "and", left: A, right: { kind: "and", left: B, right: C } });
    expect(plain("a == 1 or (b == 2 and c == 3)")).toStrictEqual({ kind: "or", left: A, right: { kind: "and", left: B, right: C } });
    expect(plain("(a == 1 or b == 2) and c == 3")).toStrictEqual({ kind: "and", left: { kind: "or", left: A, right: B }, right: C });
  });
});

const MIXED = "`and` and `or` side by side need brackets";
const NO_PART = "no part of an expression starts here";
const EARLY = "the expression ends too early";
describe("XP-003 what is refused, and where", () => {
  it.each<readonly [string, string, number, number]>([
    ["", EARLY, 0, 0],
    ["  ", EARLY, 2, 0],
    ["a ==", EARLY, 4, 0],
    ["a", EARLY, 1, 0],
    ["a in [1", EARLY, 7, 0],
    ["a == 1 and b == 2 or c == 3", MIXED, 18, 2],
    ["a == 1 or b == 2 and c == 3", MIXED, 17, 3],
    ["(a == 1 or b == 2 and c == 3)", MIXED, 18, 3],
    ["not a == 1", "expected `(`", 4, 1],
    ["not not (a == 1)", "expected `(`", 4, 3],
    ["(a == 1", EARLY, 7, 0],
    ["(a == 1 b", "expected `)`", 8, 1],
    ["a == 1)", "text after the end of the expression", 6, 1],
    ["a == 1 b == 2", "text after the end of the expression", 7, 1],
    ["a b", "expected a comparison", 2, 1],
    ["a = 1", NO_PART, 2, 1],
    ["a === 1", NO_PART, 4, 1],
    ["a == 1 && b == 2", NO_PART, 7, 1],
    ["1 == a", "expected a path", 0, 1],
    ["'a' == a", "expected a path", 0, 3],
    ["null == a", "expected a path", 0, 4],
    ["and == 1", "expected a path", 0, 3],
    ["or == 1", "expected a path", 0, 2],
    ["is == 1", "expected a path", 0, 2],
    ["contains == 1", "expected a path", 0, 8],
    ["a contains 1", "expected a path", 11, 1],
    ["a contains in", "expected a path", 11, 2],
    ["a == null", "expected a literal", 5, 4],
    ["a == not", "expected a literal", 5, 3],
    ["a == (1)", "expected a literal", 5, 1],
    ["a in []", "expected a literal", 6, 1],
    ["a in [1,]", "expected a literal", 8, 1],
    ["a in [1 2]", "expected `]`", 8, 1],
    ["a in (1)", "expected `[`", 5, 1],
    ["a in [null]", "expected a literal", 6, 4],
    ["a in [now]", "expected a literal", 6, 3],
    ["a in [actor]", "expected a literal", 6, 5],
    ["a in [loan.state]", "expected a literal", 6, 10],
    ["a not contains b", "expected `in`", 6, 8],
    ["a is 1", "expected `null`", 5, 1],
    ["a is not 1", "expected `null`", 9, 1],
    ["a. == 1", NO_PART, 1, 1],
    ["a..b == 1", NO_PART, 1, 1],
    ["a == 'x", NO_PART, 5, 1],
    ["本 == 1", NO_PART, 0, 1],
    ["a\u00A0== 1", NO_PART, 1, 1],
    ["a\f== 1", NO_PART, 1, 1],
    ["a\v== 1", NO_PART, 1, 1],
    ["1 == a ~", NO_PART, 7, 1],
    ["not a == 01 ~", NO_PART, 9, 1],
    ["1 == a or b == 2 and c == 3", "expected a path", 0, 1],
  ])("XP-003 `%s`", (source, message, offset, length) => expect(refusalOf(source)).toStrictEqual([message, offset, length]));

  it("XP-003 the two words side by side, and a `not` without a bracket, are refused", () => {
    expect(refusalOf("a == 1 and b == 2 or c == 3")?.[0]).toBe(MIXED);
    expect(refusalOf("not a == 1")?.[0]).toBe("expected `(`");
  });

  it("XP-003 a list without a value, or with a path or a null in it, is refused", () => {
    expect(["a in []", "a not in []", "a in [b.c]", "a in [now]", "a in [null]", "a in [1, b.c]", "a in [1, now]", "a in [1, null]", "a == null"].filter((source) => refusalOf(source) === null)).toStrictEqual([]);
  });

  it("XP-003 control: with brackets both are taken", () => {
    expect(refusalOf("(a == 1 and b == 2) or c == 3")).toBeNull();
    expect(refusalOf("not (a == 1)")).toBeNull();
  });
});

const NOT_HELD = "a number that cannot be held exactly, or a zero with a sign";
describe("XP-004 a value has one way to be written, and is held as it is", () => {
  it.each<readonly [string, string]>([
    ["01", NO_PART], ["+1", NO_PART], [".5", NO_PART], ["1.", NO_PART], ["1e3", NO_PART], ["0x1", NO_PART], ["1_000", NO_PART], ["1a", NO_PART], ["1.5.2", NO_PART], ["- 1", NO_PART],
    ["-0", NOT_HELD], ["-0.0", NOT_HELD], ["-0.00", NOT_HELD],
    ["9007199254740992", NOT_HELD], ["-9007199254740992", NOT_HELD],
    [`1.${"0".repeat(31)}`, NOT_HELD], [`${"9".repeat(32)}.0`, NOT_HELD],
    ["'a\0'", NO_PART], ["'\uD83D'", NO_PART], ["'\uDE00a'", NO_PART],
  ])("XP-004 %j is refused", (text, message) => expect(refusalOf(`a == ${text}`)?.[0]).toBe(message));

  it("XP-004 a needless zero, a sign on a zero, an exponent and half a character are refused in a text", () => {
    expect(["a == 01", "a == -0", "a == 1e3", "a == '\uD83D'", "a == '\0'"].filter((source) => refusalOf(source) === null)).toStrictEqual([]);
  });

  it("XP-004 only a value of the form comes out of the two makers", () => {
    expect([1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, -(2 ** 53), -0].map(wholeNumber)).toStrictEqual([null, null, null, null, null, null]);
    expect(["", "+1", "01", "-0", "-0.0", "1.", ".5", "1e3", " 1", "1\n", "１", "1".repeat(32), `0.${"1".repeat(31)}`].map(decimalText).filter((one) => one !== null)).toStrictEqual([]);
  });

  it("XP-004 control: the last value of the form on each side is taken", () => {
    expect([0, 2 ** 53 - 1, -(2 ** 53 - 1)].map(wholeNumber)).toStrictEqual([0, 2 ** 53 - 1, -(2 ** 53 - 1)]);
    const texts = ["0", "0.0", "-0.5", "-1", "10.50", "9".repeat(31), `-${"9".repeat(31)}.${"9".repeat(30)}`, "1.0000"];
    expect(texts.map(decimalText)).toStrictEqual(texts);
    expect(plain("a == -9007199254740991")).toStrictEqual(compare("a", "==", whole(-9007199254740991)));
    expect(plain(`a == ${"9".repeat(31)}.${"9".repeat(30)}`)).toStrictEqual(compare("a", "==", { kind: "decimal", text: `${"9".repeat(31)}.${"9".repeat(30)}` }));
  });
});

describe("XP-005 a span says where a part is written", () => {
  const written = (source: string): readonly string[] => {
    const spans: string[] = [];
    JSON.stringify(treeOf(source), (key, value: { offset: number; length: number }) => {
      if (key === "span") spans.push(source.slice(value.offset, value.offset + value.length));
      return value;
    });
    return spans.toSorted();
  };

  it("XP-005 every condition and every path carries its own text", () => {
    expect(written("(a.b == 'x' and  c in [1, 2] ) or d is not null or e contains f.g or h < i.j")).toStrictEqual([
      "a.b", "a.b == 'x'", "c", "c in [1, 2]", "d", "d is not null", "e", "e contains f.g", "f.g", "h", "h < i.j", "i.j",
    ]);
    expect(written("a not in [1]")).toStrictEqual(["a", "a not in [1]"]);
  });

  it("XP-005 control: blanks before a condition move it, and a character of two units counts as two", () => {
    expect(treeOf("a == 1")).toMatchObject({ span: { offset: 0, length: 6 } });
    expect(treeOf("  a == '\u{1F4D6}'")).toMatchObject({ span: { offset: 2, length: 9 } });
  });
});

describe("XP-006 the size has an end", () => {
  const nested = (deep: number, open = "("): string => `${open.repeat(deep)}a == 1${")".repeat(deep)}`;
  const padded = (length: number): string => "a == 1".padEnd(length, " ");

  it("XP-006 the 65th bracket and the 10,001st character are refused", () => {
    expect(refusalOf(nested(65))).toStrictEqual(["brackets are at most 64 deep", 64, 1]);
    expect(refusalOf(nested(65, "not ("))?.[0]).toBe("brackets are at most 64 deep");
    expect(refusalOf(`(a == 1) and (a == 1) and ${nested(65)}`)?.[0]).toBe("brackets are at most 64 deep");
    for (const long of [padded(10_001), "~".padEnd(10_001, " ")]) expect(refusalOf(long)).toStrictEqual(["an expression is at most 10000 characters long", 10_000, 1]);
  });

  it("XP-006 control: one less is taken, and brackets side by side are not deep", () => {
    expect(plain(nested(64))).toStrictEqual(A);
    expect(plain(padded(10_000))).toStrictEqual(A);
    expect(refusalOf(Array.from({ length: 100 }, () => "(a == 1)").join(" and "))).toBeNull();
    expect(refusalOf(Array.from({ length: 900 }, () => "a == 1").join(" or "))).toBeNull();
  });
});

const SOURCES = [
  "a == 1", "a != -1.50", "a <= 'it''s'", "a == 'b''c'' or d == ''e'", "a > now", "a >= actor.id", "a < loan.pages", "a in [1, 2.0, lost, 'x']", "a contains b.c", "a is null",
  "not (a in [1])", "not (a is null)", "not (not (a == 1))", "not (a == 1 and b == 2)",
  "a == 1 and b == 2 and c == 3", "a == 1 and (b == 2 and c == 3)", "a == 1 or (b == 2 or c == 3)",
  "(a == 1 or b == 2) and c == 3", "a == 1 or (b == 2 and c == 3)", "(a == 1 and b == 2) or (c == 3 and d == 4)",
];
describe("XP-007 the canonical text", () => {
  it.each(SOURCES)("XP-007 `%s` is its own canonical text, and has the same tree again", (source) => expect(printExpr(treeOf(source))).toBe(source));

  it("XP-007 two ways to write one tree have one text", () => {
    expect(["a not in [1]", "not(a in[1])"].map((source) => printExpr(treeOf(source)))).toStrictEqual(["not (a in [1])", "not (a in [1])"]);
    expect(printExpr(treeOf("((a==1)and\n(b==2))"))).toBe("a == 1 and b == 2");
  });

  it("XP-007 a text at the limit may have a canonical text over it, which is refused and not read as another tree", () => {
    const source = `${"not (".repeat(64)}a not in [1]${")".repeat(64)}`;
    expect(refusalOf(source)).toBeNull();
    expect(refusalOf(printExpr(treeOf(source)))?.[0]).toBe("brackets are at most 64 deep");
  });

  it("XP-007 control: two trees have two texts", () => {
    expect(new Set(SOURCES.map((source) => printExpr(treeOf(source)))).size).toBe(SOURCES.length);
    expect(printExpr(treeOf("a == 1 and (b == 2 and c == 3)"))).not.toBe(printExpr(treeOf("a == 1 and b == 2 and c == 3")));
  });
});

describe("XP-008 the tree with other paths", () => {
  const source = "a == b.c and (d in [1] or not (e contains f)) and g is null and h == 1";

  it("XP-008 every path is asked for once, in the order in which it is written, and the rest stays", () => {
    const seen: string[] = [];
    const ast = treeOf(source);
    const upper = mapPaths(ast, ({ segments, span }) => {
      seen.push(segments.join("."));
      return { segments: segments.map((one) => one.toUpperCase()), span };
    });
    expect(seen).toStrictEqual(["a", "b.c", "d", "e", "f", "g", "h"]);
    expect(printExpr(upper)).toBe("A == B.C and (D in [1] or not (E contains F)) and G is null and H == 1");
    expect(ast).toStrictEqual(treeOf(source));
  });

  it("XP-008 control: with the same paths the tree is the same", () => expect(mapPaths(treeOf(source), (path) => path)).toStrictEqual(treeOf(source)));
});
