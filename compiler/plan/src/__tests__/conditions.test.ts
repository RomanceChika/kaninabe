import { toCanonicalJson } from "@kaninabe/base/findings";
import { mapPaths, typeExpr } from "@kaninabe/expr";
import type { Expr, PathType, TypedPath } from "@kaninabe/expr";
import { condOf, fixedIdent, fixedNumber, paramName, recordOf } from "@kaninabe/plan";
import type { Operand, QName } from "@kaninabe/plan";
import { describe, expect, it } from "vitest";

const TYPES = {
  "loan.pages": { kind: "integer", nullable: false }, state: { kind: "enum", values: ["on_loan", "lost"], nullable: false }, due_at: { kind: "datetime", nullable: true }, pages: { kind: "integer", nullable: false },
  price: { kind: "decimal", nullable: true }, readers: { kind: "ref_set", nullable: false }, constructor: { kind: "text", nullable: false }, "actor.id": { kind: "ref", nullable: false }, "loan.ended_at": { kind: "datetime", nullable: false },
} as const satisfies Record<string, Omit<PathType<unknown>, "resolved">>;
const SOURCE = "(state == on_loan and due_at < loan.ended_at) or not (pages in [1, 2] and price > loan.pages and readers contains actor.id and due_at is not null and constructor == 'a')";

const exprOf = (source: string): Expr<string> => {
  const known = new Map<string, Omit<PathType<unknown>, "resolved">>(Object.entries(TYPES));
  const read = typeExpr(source, {
    resolve: (segments) => {
      const type = known.get(segments.join("."));
      return type === undefined ? { ok: false, reason: "no such path" } : { ok: true, type: { ...type, resolved: `node of ${segments.join(".")}` } };
    },
  }, "formal");
  if (!read.ok) throw new Error(toCanonicalJson(read.problems));
  return read.expr;
};
const operandOf = ({ key }: TypedPath<string>): Operand =>
  key === "actor.id" ? { k: "actor_id" } : { k: "column", row: key.startsWith("loan.") ? "new" : "target", column: fixedIdent(key.replace("loan.", "")) };

describe("recordOf", () => {
  it("PK-012 a name that is written twice is an error, wherever it stands and even with an equal value", () => {
    const names = ["a", "b", "c", "constructor", "__proto__"];
    for (const again of names) expect(() => recordOf([...names, again].map((name) => [name, 1] as const))).toThrow(`${JSON.stringify(again)} is written twice`);
    expect(() => recordOf([["a", undefined], ["a", 1]])).toThrow("is written twice");
  });
  it("PK-012 control: names that JavaScript gives a meaning to are names like any other, and a name that is not there is not found", () => {
    const made = recordOf(new Map([["constructor", 1], ["b", 2], ["__proto__", 3], ["a", 4]]));
    expect(Object.entries(made)).toStrictEqual([["constructor", 1], ["b", 2], ["__proto__", 3], ["a", 4]]);
    expect([made["toString"], made["hasOwnProperty"], "valueOf" in made]).toStrictEqual([undefined, undefined, false]);
    expect(toCanonicalJson(made)).toBe("{\"__proto__\":3,\"a\":4,\"b\":2,\"constructor\":1}");
    expect([Object.keys(recordOf([])), "constructor" in recordOf([])]).toStrictEqual([[], false]);
  });
});

describe("condOf", () => {
  it("PK-013 a path that means two things in one expression is an error, whether the operands or the kinds differ", () => {
    const expr = exprOf("due_at < loan.ended_at and pages == 1 and due_at is not null");
    // In each group the operands differ from each other in one part alone.
    const [name, other, value] = [fixedIdent("due_at"), fixedIdent("lent_at"), fixedNumber(1)];
    const loans: QName = { schema: "base", name: fixedIdent("loans") };
    const books: QName = { schema: "base", name: fixedIdent("books") };
    const [p, q] = [paramName(fixedIdent("p_a")), paramName(fixedIdent("p_b"))];
    const change = { k: "change", param: p, key: name, type: "date", onAbsent: { k: "now" } } as const;
    const reach = { k: "reach", from: "target", steps: [{ table: loans, via: name }], column: name } as const;
    const groups: readonly (readonly Operand[])[] = [
      [{ k: "column", row: "target", column: name }, { k: "column", row: "new", column: name }, { k: "column", row: "target", column: other }, { k: "now" }, { k: "actor_id" }],
      [reach, { ...reach, from: "actor" }, { ...reach, column: other }, { ...reach, steps: [] }, { ...reach, steps: [{ table: books, via: name }] }, { ...reach, steps: [{ table: loans, via: other }] }],
      [{ k: "param", name: p }, { k: "param", name: q }],
      [change, { ...change, param: q }, { ...change, key: other }, { ...change, type: "text" }, { ...change, onAbsent: { k: "actor_id" } }],
      [{ k: "literal", type: "integer", value }, { k: "literal", type: "bigint", value }, { k: "literal", type: "integer", value: fixedNumber(2) }, { k: "literal", type: "integer", value: null }],
    ];
    for (const group of groups) for (const first of group) for (const second of group) {
      let asked = 0;
      const made = (): unknown => condOf(expr, (path) => (path.key === "due_at" ? ((asked += 1) === 1 ? first : second) : operandOf(path)));
      if (first === second) expect(made).not.toThrow();
      else expect(made).toThrow("the path due_at means two things in one expression");
    }
    let seen = 0;
    const ast = mapPaths(expr.ast, (path): TypedPath<string> => (path.key === "due_at" && (seen += 1) === 2 ? { ...path, type: { ...path.type, kind: "date" } } : path));
    expect(() => condOf({ ...expr, ast }, operandOf)).toThrow("the path due_at means two things in one expression");
  });
  it("PK-013 control: a path that stands twice with one meaning is one entry", () => {
    const { bind, kinds } = condOf(exprOf("due_at < loan.ended_at and pages == 1 and due_at is not null"), operandOf);
    expect([Object.keys(bind), Object.keys(kinds)]).toStrictEqual([["due_at", "loan.ended_at", "pages"], ["due_at", "loan.ended_at", "pages"]]);
  });

  it("PK-014 every path of the expression has an operand and a kind under its key, and nothing of the spec is left", () => {
    const expr = exprOf(SOURCE);
    const cond = condOf(expr, operandOf);
    const keys: string[] = [];
    mapPaths(cond.ast, (key) => keys.push(key));
    expect(keys).toStrictEqual(["state", "due_at", "loan.ended_at", "pages", "price", "loan.pages", "readers", "actor.id", "due_at", "constructor"]);
    expect(Object.keys(cond.bind)).toStrictEqual([...new Set(keys)]);
    expect(Object.entries(cond.kinds)).toStrictEqual([...new Set(keys)].map((key) => [key, new Map(Object.entries(TYPES)).get(key)?.kind]));
    const [target, loan] = [(column: string) => ({ k: "column", row: "target", column }), (column: string) => ({ k: "column", row: "new", column })];
    expect(Object.entries(cond.bind)).toStrictEqual([
      ["state", target("state")], ["due_at", target("due_at")], ["loan.ended_at", loan("ended_at")], ["pages", target("pages")], ["price", target("price")],
      ["loan.pages", loan("pages")], ["readers", target("readers")], ["actor.id", { k: "actor_id" }], ["constructor", target("constructor")],
    ]);
    expect([cond.bind["toString"], cond.kinds["toString"]]).toStrictEqual([undefined, undefined]);
    expect(toCanonicalJson(cond)).not.toContain("node of");
  });
  it("PK-014 control: the operators, the literals and the text of the expression stay as they are, and the expression is not changed", () => {
    const expr = exprOf(SOURCE);
    const before = toCanonicalJson(expr);
    const cond = condOf(expr, operandOf);
    expect(cond.ast).toStrictEqual(mapPaths(expr.ast, ({ key }) => key));
    expect(condOf(exprOf("not (pages in [1, 2] and price > loan.pages)"), operandOf).ast).toMatchObject({
      kind: "not", operand: {
        kind: "and", left: { kind: "in", path: "pages", values: [{ kind: "number", value: 1 }, { kind: "number", value: 2 }] }, right: { kind: "compare", op: ">", path: "price", rhs: { kind: "path", path: "loan.pages" } },
      },
    });
    expect(cond.source).toBe(expr.source);
    expect(toCanonicalJson(expr)).toBe(before);
  });
});
