import { describe, expect, it } from "vitest";
import { plants } from "../arch/src/__tests__/plants.ts";
import { rowsWithoutPlantPair } from "../arch/src/plant-pairs.ts";
import { checkRows } from "../checks.table.ts";

const names = new Set(Object.keys(plants));

describe("the plant meta-test", () => {
  it("is green on the real table: every row has a red and a silent plant", () => {
    expect(rowsWithoutPlantPair(checkRows, names)).toEqual([]);
  });

  it("has one row per check id", () => {
    const ids = checkRows.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("is red for a row without a silent plant", () => {
    const rows = [...checkRows, { id: "x", summary: "s", red: "base-imports-spec", silent: "" }];
    expect(rowsWithoutPlantPair(rows, names)).toEqual(["x"]);
  });

  it("is red for a row without a red plant", () => {
    const rows = [{ id: "x", summary: "s", red: "", silent: "expr-imports-base" }];
    expect(rowsWithoutPlantPair(rows, names)).toEqual(["x"]);
  });

  it("is red for a plant name that is not defined", () => {
    const rows = [{ id: "x", summary: "s", red: "no-such-plant", silent: "expr-imports-base" }];
    expect(rowsWithoutPlantPair(rows, names)).toEqual(["x"]);
  });

  it("is red when one plant is used for both roles", () => {
    const rows = [{ id: "x", summary: "s", red: "base-imports-spec", silent: "base-imports-spec" }];
    expect(rowsWithoutPlantPair(rows, names)).toEqual(["x"]);
  });

  it("holds no plant that no row uses", () => {
    const used = new Set<string>(checkRows.flatMap((r) => [r.red, r.silent]));
    expect([...names].filter((n) => !used.has(n))).toEqual([]);
  });
});
