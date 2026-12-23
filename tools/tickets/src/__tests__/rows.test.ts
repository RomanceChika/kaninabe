import { describe, expect, it } from "vitest";
import { viewOf } from "../rows.ts";
import { unit } from "./support.ts";

const table = (...units: ReturnType<typeof unit>[]) => ({ rule: "r", otherPlaces: [], units });

describe("the rows that are looked at", () => {
  it("takes the PR rows at or before the stage, and counts the later ones", () => {
    const v = viewOf(table(unit("A"), unit("B", { stage: 1 }), unit("C", { stage: 2 })), 1);
    expect(v.rows.map((r) => r.id)).toEqual(["A", "B"]);
    expect(v.later).toBe(1);
    expect(v.product).toEqual([]);
  });

  it("leaves out a row with a host (it is not a PR), and counts it nowhere", () => {
    const v = viewOf(table(unit("A"), unit("H", { host: "A", stage: 5 })), 0);
    expect(v.rows.map((r) => r.id)).toEqual(["A"]);
    expect(v.later).toBe(0);
  });

  it("leaves out a row whose place starts with `the product`, whatever its stage, and names it; a place that only mentions product is looked at", () => {
    const v = viewOf(table(unit("P", { place: "the product" }), unit("Q", { place: "the product (x)", stage: 4 }), unit("R", { place: "tools/product-ci" }), unit("S", { place: "spec/product" })), 0);
    expect(v.product).toEqual(["P", "Q"]);
    expect(v.rows.map((r) => r.id)).toEqual(["R", "S"]);
    expect(v.later).toBe(0);
  });

  it("does not need a brief to look at a row", () => {
    expect(viewOf(table(unit("A")), 0).rows).toHaveLength(1);
  });
});
