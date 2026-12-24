import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  architectureSchema,
  datesSchema,
  gateSchema,
  treeSchema,
} from "../schemas.ts";
import { readRootJson as readJson } from "./read-root.ts";

const interfaceChange = { windowDays: 7, maxMergedContractPrs: 5, sameBoundaryChanges: 2 };
const dates = {
  offset: "-11:00",
  stage1Opens: "2026-12-26",
  start: "2026-12-09",
  stages: { "0": { due: "2026-12-12", lanes: 4 }, "1": { due: "2026-12-28", lanes: 4 }, "2": { due: "2027-01-17", lanes: 5 } },
  checkpoints: { A: { due: "2026-12-19" }, B: { due: "2026-12-23" } },
  completion: { target: "2027-01-31", committed: "2027-02-14" },
  stop: { checkpointBNotMetBy: "2026-12-27", forecastLaterThan: "2027-02-14", pointsStages0and1: 150, pointsPer1000LinesFirst10ModulePrs: 2.3, interfaceChange },
  wip: { maxOpenHours: { externalReview: 48, other: 24 }, maxIdleHours: 12, maxOpen: { "0": 10, "1": 12 } },
  givenRestrictedFrom: "2026-12-25T00:00Z",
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
  it("accepts a table with every date filled in", () => {
    expect(datesSchema.safeParse(dates).success).toBe(true);
  });

  const put = (o: Record<string, unknown>, [k = "", ...rest]: string[], v: unknown): unknown => ({ ...o, [k]: rest.length ? put(z.record(z.string(), z.unknown()).parse(o[k]), rest, v) : v });
  const places = ["start", "stage1Opens", "stages.0.due", "stages.2.due", "checkpoints.A.due", "completion.target", "completion.committed", "stop.checkpointBNotMetBy", "stop.forecastLaterThan"];
  it.each(places)("accepts an empty date (null) at %s, and refuses a missing key and a day the calendar has not", (place) => {
    expect([null, undefined, "2026-02-30"].map((value) => datesSchema.safeParse(put(dates, place.split("."), value)).success)).toEqual([true, false, false]);
  });

  it.each([
    ["a date without leading zeros", { ...dates, start: "2026-12-9" }],
    ["a date-time with an offset", { ...dates, start: "2026-12-09T00:00:00+09:00" }],
    ["a date-time without an offset", { ...dates, start: "2026-12-09T00:00:00" }],
    ["an hour of the offset out of range", { ...dates, offset: "+15:00" }],
    ["a minute of the offset out of range", { ...dates, offset: "+09:60" }],
    ["an offset without a sign", { ...dates, offset: "09:00" }],
    ["a field it does not know", { ...dates, extra: 1 }],
    ["a field it does not know inside the interface change", { ...dates, stop: { ...dates.stop, interfaceChange: { ...interfaceChange, extra: 1 } } }],
    ["an empty (null) window of the interface change", { ...dates, stop: { ...dates.stop, interfaceChange: { ...interfaceChange, windowDays: null } } }],
    ["a missing completion", { ...dates, completion: undefined }],
    ["a missing offset", { ...dates, offset: undefined }],
    ["a missing interface change", { ...dates, stop: { ...dates.stop, interfaceChange: undefined } }],
    ["a missing window of the interface change", { ...dates, stop: { ...dates.stop, interfaceChange: { ...interfaceChange, windowDays: undefined } } }],
    ["a missing limit of merged contract changes", { ...dates, stop: { ...dates.stop, interfaceChange: { ...interfaceChange, maxMergedContractPrs: undefined } } }],
    ["a missing limit of changes at one boundary", { ...dates, stop: { ...dates.stop, interfaceChange: { ...interfaceChange, sameBoundaryChanges: undefined } } }],
    ["a stage key that is not a number", { ...dates, stages: { zero: { due: "2026-12-12", lanes: 4 } } }],
    ["zero lanes", { ...dates, stages: { "0": { due: "2026-12-12", lanes: 0 } } }],
  ])("refuses %s", (_label, value) => {
    expect(datesSchema.safeParse(value).success).toBe(false);
  });
});
