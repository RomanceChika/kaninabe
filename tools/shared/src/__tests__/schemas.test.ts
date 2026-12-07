import { describe, expect, it } from "vitest";
import {
  architectureSchema,
  datesSchema,
  gateSchema,
  treeSchema,
} from "../schemas.ts";
import { readRootJson as readJson } from "./read-root.ts";

const dates = {
  start: "2026-12-09",
  stages: { "0": { due: "2026-12-12", lanes: 4 }, "1": { due: "2026-12-28", lanes: 4 }, "2": { due: "2027-01-17", lanes: 5 } },
  checkpoints: { A: { due: "2026-12-19" }, B: { due: "2026-12-23" } },
  completion: { target: "2027-01-31", committed: "2027-02-14" },
  stop: { checkpointBNotMetBy: "2026-12-27", forecastLaterThan: "2027-02-14", pointsStages0and1: 150, pointsPer1000LinesFirst10ModulePrs: 2.3 },
  wip: { maxOpenHours: { externalReview: 48, other: 24 }, maxIdleHours: 12, maxOpen: { "0": 10, "1": 12 } },
};

describe("architecture sources", () => {
  it("accepts the two design files as they are", () => {
    const tree = readJson("arch/v3/module-tree.json");
    const gate = readJson("arch/v3/gate-data.json");
    expect(treeSchema.safeParse(tree).success).toBe(true);
    expect(gateSchema.safeParse(gate).success).toBe(true);
    expect(architectureSchema.safeParse({ tree, gate }).success).toBe(true);
  });

  it("refuses a field it does not know", () => {
    const gate = gateSchema.parse(readJson("arch/v3/gate-data.json"));
    expect(gateSchema.safeParse({ ...gate, extra: 1 }).success).toBe(false);
  });

  it("refuses a module row with a wrong visibility", () => {
    const tree = treeSchema.parse(readJson("arch/v3/module-tree.json"));
    const first = { ...tree.modules[0], visibility: "secret" };
    expect(treeSchema.safeParse({ ...tree, modules: [first] }).success).toBe(false);
  });
});

describe("plan/dates.json", () => {
  it("accepts the initial content of plan/dates.json", () => {
    expect(datesSchema.safeParse(dates).success).toBe(true);
  });

  it.each([
    ["a date without leading zeros", { ...dates, start: "2026-12-9" }],
    ["a missing completion", { ...dates, completion: undefined }],
    ["a stage key that is not a number", { ...dates, stages: { zero: { due: "2026-12-12", lanes: 4 } } }],
    ["zero lanes", { ...dates, stages: { "0": { due: "2026-12-12", lanes: 0 } } }],
  ])("refuses %s", (_label, value) => {
    expect(datesSchema.safeParse(value).success).toBe(false);
  });
});
