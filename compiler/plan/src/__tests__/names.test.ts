import type { SourceLoc } from "@kaninabe/base/findings";
import { expectedKeyOf, fixedIdent, ident, namer, numberedRow, paramName, primaryKeyOf } from "@kaninabe/plan";
import type { LoweringProblem } from "@kaninabe/plan";
import { describe, expect, it } from "vitest";

const at: SourceLoc = { file: "domain/loan.yaml", pointer: "fields.due_at" };
const LONGEST = "a".repeat(63);
const GOOD = ["loans", "_", "_loans", "a", "z", "a0", "a9", "loan_2", "a__b", "constructor", "__proto__", "select", "x_", "_9", "oid", "xmin_", "_ctid", "_".repeat(62), `${"_".repeat(62)}a`, LONGEST];
const BAD = [
  "", " ", "9loans", "0", "Loans", "loanS", "loan-s", "loan s", " loans", "loans ", "loans\n", "\nloans", "loans\0", "loan\"s", "loan's", "loan;s", "loan.s", "loan$1", "loan/*", "loans--", "loan(s)",
  "貸出", "loané", "loan\u0301", "ａ", "loan\u200b", "\u017f", "\u212a", "\ud83d", "😀", `${LONGEST}a`, "é".repeat(40), "tableoid", "xmin", "cmin", "xmax", "cmax", "ctid", "_".repeat(63),
];

/** `namer` with the list that it fills. */
const collected = (): { readonly name: ReturnType<typeof namer>; readonly found: readonly LoweringProblem[] } => {
  const found: LoweringProblem[] = [];
  return { name: namer((problem) => found.push(problem)), found };
};

describe("a name of the database", () => {
  it("PK-001 ident refuses every text that PostgreSQL would fold, cut or read as more than a name", () => {
    expect(BAD.filter((text) => typeof ident(text, at) === "string")).toStrictEqual([]);
  });
  it("PK-001 control: a lower-case name of at most 63 bytes comes back unchanged, a reserved word too", () => {
    expect(GOOD.map((text) => ident(text, at))).toStrictEqual(GOOD);
  });

  it("PK-002 a bad name is the problem PK1 at the place where it is written, with the text and the fix", () => {
    expect(ident("Due\n", at)).toStrictEqual({
      id: "PK1", class: "invalid", at, subject: { kind: "file", id: "domain/loan.yaml" },
      message: "\"Due\\n\" cannot be a name of the database.", fix: "Use a to z, 0 to 9 and _, with no digit in front, and at most 63 characters, and no name of a system column of PostgreSQL (tableoid, xmin, cmin, xmax, cmax, ctid), and not 63 times _.",
    });
  });
  it("PK-002 control: another place and another text are another problem", () => {
    const other = { file: "domain/book.yaml", line: 9 };
    expect(ident("", other)).toMatchObject({ at: other, subject: { id: "domain/book.yaml" }, message: "\"\" cannot be a name of the database." });
  });

  it("PK-003 fixedIdent throws for every text that ident refuses", () => {
    expect(BAD.filter((text) => { try { fixedIdent(text); return true; } catch { return false; } })).toStrictEqual([]);
    expect(() => fixedIdent("Lo\nans")).toThrow("not a name of the database: \"Lo\\nans\"");
  });
  it("PK-003 control: it gives every other text back", () => {
    expect(GOOD.map(fixedIdent)).toStrictEqual(GOOD);
  });
});

describe("namer", () => {
  it("PK-004 gives _ for a bad name each time, and reports it once for each place and each text, in the order of the calls", () => {
    const { name, found } = collected();
    // Each differs from `at` in one part of the place alone.
    const others = [{ ...at, pointer: "fields.lent_at" }, { ...at, file: "domain/book.yaml" }, { ...at, line: 4 }, { ...at, line: 5 }];
    const calls = [["B", at], ["A", at], ["B", at], ...others.map((other) => ["B", other] as const), ["A", at], ["B", { ...at }], ...others.map((other) => ["B", { ...other }] as const)] as const;
    expect(calls.map(([text, place]) => name(text, place))).toStrictEqual(calls.map(() => "_"));
    expect(found).toStrictEqual([ident("B", at), ident("A", at), ...others.map((other) => ident("B", other))]);
  });
  it("PK-004 control: a good name is itself and is no problem, and two namers do not share what they have seen", () => {
    const [first, second] = [collected(), collected()];
    expect(first.name("loans", at)).toBe("loans");
    expect(first.found).toStrictEqual([]);
    first.name("B", at);
    second.name("B", at);
    expect([first.found.length, second.found.length]).toStrictEqual([1, 1]);
  });
});

describe("the names that are made of another", () => {
  const loans = { schema: "base", name: fixedIdent("loans") } as const;

  it("PK-005 a made name that has grown too long is refused like any other", () => {
    expect(ident(primaryKeyOf({ name: { schema: "base", name: fixedIdent("a".repeat(59)) } }), at)).toMatchObject({ id: "PK1" });
    expect(ident(expectedKeyOf("a".repeat(55)), at)).toMatchObject({ id: "PK1" });
  });
  it("PK-005 control: the names are <table>_pkey and expected_<state column>, and the longest that fits is a name", () => {
    expect([primaryKeyOf({ name: loans }), expectedKeyOf("status")]).toStrictEqual(["loans_pkey", "expected_status"]);
    expect(typeof ident(primaryKeyOf({ name: { schema: "base", name: fixedIdent("a".repeat(58)) } }), at)).toBe("string");
    expect(typeof ident(expectedKeyOf("a".repeat(54)), at)).toBe("string");
  });
});

describe("the names inside a function", () => {
  it("PK-018 paramName throws for a name without the prefix, and numberedRow for a number that is no count", () => {
    for (const name of ["id", "p", "pid", "x_p_id", "__", "actor_id"]) expect(() => paramName(fixedIdent(name))).toThrow(`the name of a parameter starts with p_: "${name}"`);
    for (const index of [-1, 0.5, 1e21, NaN, Infinity, -Infinity]) for (const kind of ["guard", "lock"] as const) expect(() => numberedRow(kind, index)).toThrow(`no number of a row: ${index}`);
  });
  it("PK-018 ident takes a name with the prefix: this module does not keep a column apart from a parameter", () => {
    expect(ident("p_actor_id", at)).toBe(paramName(fixedIdent("p_actor_id")));
  });
  it("PK-018 control: a name with the prefix and a count are taken, and so is the _ that stands for a name that was reported", () => {
    expect(["p_id", "p_", "_"].map((name) => paramName(fixedIdent(name)))).toStrictEqual(["p_id", "p_", "_"]);
    expect([numberedRow("guard", 0), numberedRow("guard", 12), numberedRow("lock", 1), numberedRow("lock", 1000)]).toStrictEqual(["guard0", "guard12", "lock1", "lock1000"]);
  });
});
