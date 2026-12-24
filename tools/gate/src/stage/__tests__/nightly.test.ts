import { describe, expect, it } from "vitest";
import { DONE0, datesOf, doneOf, listOf, nightly, named, recordOf, run } from "./support.ts";

const GREEN = { code: 0, out: ["gate stage: green"] };

describe("gate stage, for the nightly run: stage-overdue", () => {
  it("names a stage past its due day with no record, one line for it", () => {
    const r = run(nightly("2026-12-26T00:00:00+09:00"));
    expect([r.code, named(r.out), r.out.at(-1)]).toEqual([1, ["stage-overdue stage 0"], "gate stage: 1 finding(s)"]);
  });
  it("does not name the due day itself, to its last second", () => {
    expect(run(nightly("2026-12-25T23:59:59+09:00"))).toEqual(GREEN);
  });
  it("names the first second of the next day", () => {
    expect(named(run(nightly("2026-12-26T00:00:00+09:00")).out)).toEqual(["stage-overdue stage 0"]);
  });
  it("counts the day at the offset of the table, not in UTC", () => {
    expect(named(run(nightly("2026-12-25T15:00:00Z")).out)).toEqual(["stage-overdue stage 0"]);
    expect(run(nightly("2026-12-25T14:59:59Z"))).toEqual(GREEN);
    expect(run(nightly("2026-12-26T04:00:00+14:00"))).toEqual(GREEN);
    expect(run(nightly("2026-12-26T04:59:59Z"), { "plan/dates.json": datesOf("2026-12-25", null, "-05:00") })).toEqual(GREEN);
    expect(named(run(nightly("2026-12-26T05:00:00Z"), { "plan/dates.json": datesOf("2026-12-25", null, "-05:00") }).out)).toEqual(["stage-overdue stage 0"]);
  });
  it("lets a stage whose exit is complete pass after its due day", () => {
    expect(run(nightly("2027-03-01T00:00:00+09:00"), DONE0)).toEqual(GREEN);
  });
  it("names it when the record lacks an item of the list", () => {
    expect(named(run(nightly("2026-12-26T00:00:00+09:00"), { "plan/exit-records/0.json": recordOf("0", ["a"]) }).out)).toEqual(["stage-overdue stage 0"]);
  });
  it("names it when the record has an item the list does not have", () => {
    expect(named(run(nightly("2026-12-26T00:00:00+09:00"), { "plan/exit-records/0.json": recordOf("0", ["a", "b", "q"]) }).out)).toEqual(["stage-overdue stage 0"]);
  });
  it("takes a time with fractional seconds: the last moment of the due day passes, the first of the next day is named", () => {
    expect(run(nightly("2026-12-25T23:59:59.999+09:00"))).toEqual(GREEN);
    expect(run(nightly("2026-12-25T14:59:59.999Z"))).toEqual(GREEN);
    expect(run(nightly("2026-12-25T23:59:59.5+09:00"))).toEqual(GREEN);
    expect(named(run(nightly("2026-12-26T00:00:00.000+09:00")).out)).toEqual(["stage-overdue stage 0"]);
    expect(named(run(nightly("2026-12-25T15:00:00.000Z")).out)).toEqual(["stage-overdue stage 0"]);
  });
  it("takes a year below 100 as written, not as 19xx", () => {
    expect(run(nightly("0099-01-01T12:00:00Z"))).toEqual(GREEN);
  });
  it("judges a stage after stage 1 that has a due day, by the record of that stage", () => {
    const files = { "plan/dates.json": datesOf(null, null, "+09:00", "2026-12-25"), "plan/stage-exit.json": listOf({ "2": ["i"] }) };
    expect(named(run(nightly("2026-12-26T00:00:00+09:00"), files).out)).toEqual(["stage-overdue stage 2"]);
    expect(run(nightly("2026-12-26T00:00:00+09:00"), { ...files, ...doneOf("2") })).toEqual(GREEN);
    expect(run(nightly("2026-12-25T23:59:59+09:00"), files)).toEqual(GREEN);
  });
  it("judges stages with a two-digit number, in the order of their numbers", () => {
    const files = { "plan/dates.json": datesOf(null, null, "+09:00", null, { "3": "2026-12-25", "10": "2026-12-25" }), "plan/stage-exit.json": listOf({ "3": ["i"], "10": ["i"] }) };
    expect(named(run(nightly("2026-12-26T00:00:00+09:00"), files).out)).toEqual(["stage-overdue stage 3", "stage-overdue stage 10"]);
    expect(named(run(nightly("2026-12-26T00:00:00+09:00"), { ...files, ...doneOf("10") }).out)).toEqual(["stage-overdue stage 3"]);
    expect(run(nightly("2026-12-26T00:00:00+09:00"), { ...files, ...doneOf("10"), ...doneOf("3") })).toEqual(GREEN);
  });
  it("never names a stage with no due day", () => {
    expect(run(nightly("2999-01-01T00:00:00Z"), { "plan/dates.json": datesOf(null, null) })).toEqual(GREEN);
  });
  it("names both stages when both are past their due days", () => {
    const r = run(nightly("2027-01-01T00:00:00+09:00"), { "plan/dates.json": datesOf("2026-12-25", "2026-12-28") });
    expect([r.code, named(r.out)]).toEqual([1, ["stage-overdue stage 0", "stage-overdue stage 1"]]);
  });
  it("names only the stage that is past its due day", () => {
    expect(named(run(nightly("2026-12-27T00:00:00+09:00"), { "plan/dates.json": datesOf("2026-12-25", "2026-12-28") }).out)).toEqual(["stage-overdue stage 0"]);
  });
  it("does not read the record of a stage with no due day", () => {
    expect(run(nightly("2026-12-24T10:00:00+09:00"), { "plan/exit-records/1.json": "nope", "plan/exit-records/2.json": "nope" }).code).toBe(0);
  });
  it("does not need the unit table", () => {
    expect(run(nightly("2026-12-24T10:00:00+09:00"), { "arch/v3/work-units.json": "nope" }).code).toBe(0);
  });
});
