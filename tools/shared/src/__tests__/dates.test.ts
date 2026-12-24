import { describe, expect, it } from "vitest";
import { readDates } from "../dates.ts";
import { readRoot } from "./read-root.ts";

const table = readRoot("plan/dates.json");
const refusedBy = (text: string | undefined) => {
  const result = readDates(text);
  return result.kind === "refused" ? result.reason : "accepted";
};

describe("readDates", () => {
  it.each([
    ["an absent file", undefined, "absent"],
    ["text that is not JSON", "{", "JSON"],
    ["JSON that the schema refuses", table.replace('"2026-12-25"', '"2026-02-30"'), "stages.0.due"],
    ["JSON without a key (nothing is filled in)", table.replace('"offset": "+09:00",', ""), "offset"],
    ["JSON without the start of the limit on a given", table.replace(/,\s*"givenRestrictedFrom": "[^"]*"/, ""), "givenRestrictedFrom"],
    ["a start of the limit that is a day", table.replace(/"givenRestrictedFrom": "(\d{4}-\d{2}-\d{2})T[^"]*"/, '"givenRestrictedFrom": "$1"'), "givenRestrictedFrom"],
    ["a start of the limit that is not on the calendar", table.replace(/"givenRestrictedFrom": "[^"]*"/, '"givenRestrictedFrom": "2026-02-30T00:00Z"'), "givenRestrictedFrom"],
    ["a start of the limit that is not set", table.replace(/"givenRestrictedFrom": "[^"]*"/, '"givenRestrictedFrom": null'), "givenRestrictedFrom"],
  ])("refuses %s", (_label, text, reason) => {
    expect(refusedBy(text)).toContain(reason);
  });

  it("returns the empty dates as they are, null", () => {
    const result = readDates(table);
    expect(result.kind === "ok" && [result.dates.start, result.dates.completion.target]).toEqual([null, null]);
  });
});

describe("plan/dates.json", () => {
  const dates = JSON.parse(table);

  it("holds Stage 0's target and the first day of Stage 1 in those keys, and no other date but the start of the limit on a given", () => {
    expect(dates.offset).toBe("+09:00");
    expect([dates.stages["0"].due, dates.stage1Opens]).toEqual(["2026-12-25", "2026-12-26"]);
    expect(table.match(/\d{4}-\d{2}-\d{2}/g)).toHaveLength(3);
  });

  it("holds the start of the limit on a given in its own key, to the minute", () => {
    expect(dates.givenRestrictedFrom).toBe("2026-12-25T00:00Z");
  });

  it("holds the numbers that are not dates, and the three limits of an interface change", () => {
    expect(dates.stop).toMatchObject({ pointsStages0and1: 150, pointsPer1000LinesFirst10ModulePrs: 2.3 });
    expect(dates.stop.interfaceChange).toEqual({ windowDays: 7, maxMergedContractPrs: 5, sameBoundaryChanges: 2 });
    expect(dates.wip).toEqual({ maxOpenHours: { externalReview: 48, other: 24 }, maxIdleHours: 12, maxOpen: { "0": 10, "1": 12 } });
    expect(Object.keys(dates.stages).map((k) => dates.stages[k].lanes)).toEqual([4, 4, 5]);
  });
});
