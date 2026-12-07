import { describe, expect, it } from "vitest";
import { admittedByRider, riderGlobs, riderPathsSchema } from "../riders.ts";
import { architecture, input, riderPaths } from "./support.ts";

describe("rider paths (brief S0-2a, 4.3)", () => {
  it("has a row for each rider row of gate-data.json and no other", () => {
    expect(riderPaths.rows.map((r) => r.row).sort()).toEqual(architecture.gate.riders.rows.map((r) => r.row).sort());
  });

  it("gives the globs of the rows whose host and place are the PR's, and nothing otherwise", () => {
    expect(riderGlobs(input({ kind: "module", unit: "A-03a", place: "spec/syntax" }), architecture, riderPaths)).toContain("tools/promises/**");
    expect(riderGlobs(input({ kind: "module", unit: "A-03a", place: "lower/schema" }), architecture, riderPaths)).toEqual([]);
    expect(riderGlobs(input({ kind: "module", unit: "A-04", place: "spec/syntax" }), architecture, riderPaths)).toEqual([]);
    expect(riderGlobs(input({ kind: "module", place: "spec/syntax" }), architecture, riderPaths)).toEqual([]);
  });

  it("stops when the paths file names a row that gate-data.json does not know", () => {
    const stray = { ...riderPaths, rows: [...riderPaths.rows, { row: "NOPE", place: "a", hostPlace: "a", paths: ["a/**"] }] };
    expect(() => riderGlobs(input({ kind: "module" }), architecture, stray)).toThrow(/NOPE/);
  });

  it("admits a path only when a glob covers it", () => {
    expect(admittedByRider(["tools/gate/**"], "tools/gate/a.ts")).toBe(true);
    expect(admittedByRider(["tools/gate/**"], "tools/arch/a.ts")).toBe(false);
    expect(admittedByRider([], "tools/gate/a.ts")).toBe(false);
  });

  it.each([
    ["an unknown key", { rule: "r", rows: [], extra: 1 }],
    ["a row without paths", { rule: "r", rows: [{ row: "A", place: "a", hostPlace: "a" }] }],
    ["a row with empty paths", { rule: "r", rows: [{ row: "A", place: "a", hostPlace: "a", paths: [] }] }],
    ["a row with an unknown key", { rule: "r", rows: [{ row: "A", place: "a", hostPlace: "a", paths: ["a"], x: 1 }] }],
  ])("refuses %s", (_name, value) => {
    expect(riderPathsSchema.safeParse(value).success).toBe(false);
  });
});
