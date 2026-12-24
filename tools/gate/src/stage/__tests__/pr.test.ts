import { describe, expect, it } from "vitest";
import { fake } from "../../__tests__/support.ts";
import { main } from "../../main.ts";
import { DONE0, DONE1, LIST, doneOf, listOf, named, pr, recordOf, run } from "./support.ts";

describe("gate stage, for a pull request: stage-closed", () => {
  it("names a unit of stage 1 while stage 0 has no record", () => {
    const r = run(pr("U1"));
    expect([r.code, named(r.out), r.out.at(-1)]).toEqual([1, ["stage-closed U1"], "gate stage: 1 finding(s)"]);
  });
  it("lets a unit of stage 1 in when the record of stage 0 names every item", () => {
    expect(run(pr("U1"), DONE0)).toEqual({ code: 0, out: ["gate stage: green"] });
  });
  it("names it when the record lacks an item of the list", () => {
    expect(named(run(pr("U1"), { "plan/exit-records/0.json": recordOf("0", ["a"]) }).out)).toEqual(["stage-closed U1"]);
  });
  it("names it when the record has an item the list does not have", () => {
    expect(named(run(pr("U1"), { "plan/exit-records/0.json": recordOf("0", ["a", "b", "q"]) }).out)).toEqual(["stage-closed U1"]);
  });
  it("does not name a unit of stage 0, with or without a record", () => {
    expect(run(pr("U0"))).toEqual({ code: 0, out: ["gate stage: green"] });
    expect(run(pr("U0"), DONE0).code).toBe(0);
  });
  it("makes a unit of stage 2 wait for the record of stage 1, not of stage 0", () => {
    expect(named(run(pr("U2"), DONE0).out)).toEqual(["stage-closed U2"]);
    expect(run(pr("U2"), DONE1)).toEqual({ code: 0, out: ["gate stage: green"] });
    expect(named(run(pr("U1"), DONE1).out)).toEqual(["stage-closed U1"]);
  });
  it("opens a stage from the stage before it, whatever the number: stage 3 and the two-digit stages 10 and 11", () => {
    const files = { "plan/stage-exit.json": listOf({ "2": ["i"], "9": ["i"], "10": ["i"] }) };
    expect(named(run(pr("U3"), files).out)).toEqual(["stage-closed U3"]);
    expect(run(pr("U3"), { ...files, ...doneOf("2") }).code).toBe(0);
    expect(named(run(pr("U3"), { ...files, ...doneOf("3") }).out)).toEqual(["stage-closed U3"]);
    expect(named(run(pr("U10"), { ...files, ...doneOf("10") }).out)).toEqual(["stage-closed U10"]);
    expect(run(pr("U10"), { ...files, ...doneOf("9") }).code).toBe(0);
    expect(named(run(pr("U11"), { ...files, ...doneOf("9") }).out)).toEqual(["stage-closed U11"]);
    expect(run(pr("U11"), { ...files, ...doneOf("10") }).code).toBe(0);
  });
  it("names a unit of stage 2 when the list has no stage 1 and there is no record of it", () => {
    const r = run(pr("U2"), { "plan/stage-exit.json": listOf({ "0": ["a"] }) });
    expect([r.code, named(r.out)]).toEqual([1, ["stage-closed U2"]]);
  });
  it("does not stop a pull request for a stage past its due day", () => {
    expect(run(pr("U0", "2026-12-30T10:00:00+09:00"))).toEqual({ code: 0, out: ["gate stage: green"] });
    expect(named(run(pr("U1", "2026-12-30T10:00:00+09:00")).out)).toEqual(["stage-closed U1"]);
  });
  it("does not read the record of a stage it does not judge", () => {
    expect(run(pr("U0"), { "plan/exit-records/0.json": "nope", "plan/exit-records/1.json": "nope" }).code).toBe(0);
    expect(run(pr("U1"), { ...DONE0, "plan/exit-records/1.json": "nope" }).code).toBe(0);
  });
  it("does not judge a unit of stage 0 against a list that has no stage", () => {
    expect(run(pr("U0"), { "plan/stage-exit.json": JSON.stringify({ stages: [{ stage: "5", items: [{ id: "x", must: "y" }] }] }) }).code).toBe(0);
  });
  it("keeps `gate stage exit` the command of the list and the record", () => {
    const f = fake({ "list.json": LIST, "record.json": recordOf("0", ["a", "b"]) });
    expect([main(["stage", "exit", "list.json", "record.json"], f.io), f.out]).toEqual([0, ["gate stage exit: green"]]);
  });
});
