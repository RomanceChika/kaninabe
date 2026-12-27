import { namer } from "@kaninabe/plan";
import type { LoweringProblem } from "@kaninabe/plan";
import { operandOf } from "@kaninabe/lower/access";
import type { Hop, ResolvedPath } from "@kaninabe/spec/model";
import { describe, expect, it } from "vitest";
import { at, desk, field, status } from "./library.ts";

// C-08a, arch/v3/interfaces.md section 13: what a path of the spec is in SQL.

const problems: LoweringProblem[] = [];
const name = namer((problem) => problems.push(problem));
const lowered = (path: ResolvedPath): unknown => operandOf(path, name, at("here"));
const id = field("id", { kind: "scalar", value: "ref" });
const hop = (via: string): Hop => ({ from: "loan", via, to: "book" });

describe("operandOf", () => {
  it("PA-001 gives each root its own value, and the path of the actor's id is no column", () => {
    expect(lowered({ root: "now" })).toStrictEqual({ k: "now" });
    expect(lowered({ root: "actor", field: "id" })).toStrictEqual({ k: "actor_id" });
    expect(lowered({ root: "actor", field: desk })).toStrictEqual({ k: "column", row: "actor", column: "desk" });
    expect(lowered({ root: "row", hops: [], field: status })).toStrictEqual({ k: "column", row: "target", column: "status" });
  });

  it("PA-001 control: one field on two roots is two values, and a field that is named id, now or actor is a column", () => {
    expect(lowered({ root: "row", hops: [], field: desk })).toStrictEqual({ k: "column", row: "target", column: "desk" });
    for (const odd of [id, field("now", desk.type), field("actor", desk.type)]) {
      expect(lowered({ root: "row", hops: [], field: odd })).toStrictEqual({ k: "column", row: "target", column: odd.name });
      expect(lowered({ root: "actor", field: odd })).toStrictEqual({ k: "column", row: "actor", column: odd.name });
    }
    expect(problems).toStrictEqual([]);
  });

  it("PA-017 a field whose name is no name is reported where the path stands, on both rows, and its text goes nowhere", () => {
    for (const odd of [field('x"; drop table loans; --', desk.type), field("Desk", desk.type)]) for (const [path, row] of [[{ root: "actor", field: odd }, "actor"], [{ root: "row", hops: [], field: odd }, "target"]] as const) {
      const found: LoweringProblem[] = [];
      expect(operandOf(path, namer((problem) => found.push(problem)), at("here"))).toStrictEqual({ k: "column", row, column: "_" });
      expect(found.map((problem) => [problem.id, problem.at])).toStrictEqual([["PK1", at("here")]]);
    }
  });

  it("PA-002 throws for a path over one reference or two, and names the field", () => {
    for (const hops of [[hop("book_id")], [hop("book_id"), hop("shelf_id")]]) expect(() => lowered({ root: "row", hops, field: status })).toThrow("the path to status goes over a reference");
  });

  it("PA-002 throws for a root that it does not know, whatever else the path holds", () => {
    for (const root of ["param", "session", "target", "ROW", "", null, "constructor", "__proto__"]) {
      const path: ResolvedPath = JSON.parse(JSON.stringify({ root, hops: [], field: status }));
      expect(() => lowered(path)).toThrow(`access knows no path of this kind: ${JSON.stringify(root)}`);
    }
  });

  it("PA-002 control: the same path without the reference is a column", () => {
    expect(lowered({ root: "row", hops: [], field: status })).toStrictEqual({ k: "column", row: "target", column: "status" });
  });
});
