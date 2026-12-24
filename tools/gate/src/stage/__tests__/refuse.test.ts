import { describe, expect, it } from "vitest";
import { DONE0, NOON, datesOf, doneOf, listOf, nightly, pr, recordOf, run, runOnDisk } from "./support.ts";

/** The call could not be judged: exit 2 and one line that starts with the words every judging command uses. */
const cannot = (r: { code: number; out: string[] }): void => {
  expect([r.code, r.out.length, r.out[0]?.startsWith("gate: could not run (")]).toEqual([2, 1, true]);
  expect(r.out[0]).not.toMatch(/[\p{Cc}\u2028\u2029]/u); // one line: no line break (U+2028 and U+2029 too) and no other control character, whatever the cause
};
const NIGHT = nightly("2026-12-24T10:00:00+09:00");

describe("gate stage cannot judge", () => {
  it("an input with no for", () => cannot(run({ now: NOON })));
  it("an input with an unknown for", () => cannot(run({ for: "push", now: NOON })));
  it("a pr input with no unit", () => cannot(run({ for: "pr", now: NOON })));
  it("a nightly input with a unit", () => cannot(run({ for: "nightly", unit: "U1", now: NOON })));
  it("an input with another key", () => cannot(run({ ...NIGHT, extra: 1 })));
  it("an input with no time", () => cannot(run({ for: "nightly" })));
  it("a time that is not ISO 8601 with an offset", () => {
    for (const now of ["tomorrow", "2026-12-24", "2026-12-24T10:00:00", "2026-12-24 10:00:00+09:00"]) cannot(run(nightly(now)));
  });
  it("a time the calendar does not have", () => {
    for (const now of ["2026-02-30T00:00:00Z", "2026-13-01T00:00:00Z", "2026-12-24T24:00:00Z", "2026-12-24T23:59:60Z", "2026-12-24T10:00:00+99:00", "2026-12-24T10:00:00+09:99"]) cannot(run(nightly(now)));
  });
  it("an input that is not JSON", () => cannot(run("nope")));
  it("an input file that is not there", () => cannot(run(NIGHT, { "in.json": undefined })));
  it("a unit with no row in the table", () => cannot(run(pr("NO"))));
  it("a unit with two rows in the table", () => cannot(run(pr("U1"), { "arch/v3/work-units.json": JSON.stringify({ units: [{ id: "U1", stage: 1 }, { id: "U1", stage: 0 }] }) })));
  it("a unit table that is not there or not JSON, for a pr input", () => {
    cannot(run(pr("U1"), { "arch/v3/work-units.json": undefined }));
    cannot(run(pr("U1"), { "arch/v3/work-units.json": "nope" }));
  });
  it("a table of dates that is not there", () => cannot(run(NIGHT, { "plan/dates.json": undefined })));
  it("a table of dates the schema refuses", () => {
    cannot(run(NIGHT, { "plan/dates.json": "{}" }));
    cannot(run(pr("U1"), { "plan/dates.json": datesOf("2026-02-30") }));
  });
  it("a list of exit items that is not there, for either input", () => {
    cannot(run(NIGHT, { "plan/stage-exit.json": undefined }));
    cannot(run(pr("U0"), { "plan/stage-exit.json": undefined }));
  });
  it("a list of exit items that is not JSON or has the wrong form", () => {
    cannot(run(NIGHT, { "plan/stage-exit.json": "nope" }));
    cannot(run(pr("U1"), { "plan/stage-exit.json": "{}" }));
  });
  it("a record of the judged stage that is not JSON", () => {
    cannot(run(NIGHT, { "plan/exit-records/0.json": "nope" }));
    cannot(run(pr("U1"), { "plan/exit-records/0.json": "nope" }));
  });
  it("a record of the judged stage that has the wrong form", () => {
    cannot(run(NIGHT, { "plan/exit-records/0.json": JSON.stringify({ stage: "0" }) }));
  });
  it("a record whose commit is not a commit (the judgment of `gate stage exit`)", () => {
    for (const commit of ["", "abc", "A".repeat(40), "a".repeat(41)]) {
      cannot(run(NIGHT, { "plan/exit-records/0.json": JSON.stringify({ stage: "0", commit, items: [{ id: "a", evidence: "e" }, { id: "b", evidence: "e" }] }) }));
      cannot(run(pr("U1"), { "plan/exit-records/0.json": JSON.stringify({ stage: "0", commit, items: [] }) }));
    }
  });
  it("a record that is the record of another stage", () => {
    cannot(run(NIGHT, { "plan/exit-records/0.json": recordOf("1", ["c"]) }));
    cannot(run(pr("U1"), { "plan/exit-records/0.json": recordOf("1", ["c"]) }));
  });
  it("a record of a stage the list does not have", () => {
    cannot(run(pr("U2"), { ...DONE0, "plan/exit-records/1.json": recordOf("1", ["c"]), "plan/stage-exit.json": JSON.stringify({ stages: [{ stage: "0", items: [{ id: "a", must: "x" }] }] }) }));
  });
  it("a unit table whose row has the wrong form", () => {
    cannot(run(pr("U1"), { "arch/v3/work-units.json": JSON.stringify({ units: [{ id: "U1" }] }) }));
    cannot(run(pr("U1"), { "arch/v3/work-units.json": JSON.stringify({ units: [{ id: "U1", stage: "1" }] }) }));
    for (const stage of [-1, 1.5]) cannot(run(pr("U1"), { "arch/v3/work-units.json": JSON.stringify({ units: [{ id: "U1", stage }] }) }));
  });
  it("a pr input with another key, or with no time", () => {
    cannot(run({ ...pr("U1"), extra: 1 }));
    cannot(run({ for: "pr", unit: "U1" }));
  });
  it("a unit with no name", () => cannot(run(pr(""))));
  it("an input with a key written twice is judged by the last value (the same as JSON.parse)", () => {
    const text = '{"for":"nightly","now":"2026-12-24T10:00:00+09:00","now":"2026-12-26T10:00:00+09:00"}';
    expect(run(text).out[0]).toMatch(/^stage-overdue stage 0:/);
    expect(run('{"for":"nightly","unit":"U1","for":"pr","now":"2026-12-24T10:00:00+09:00"}').code).toBe(1);
    expect(run('{"for":"nightly","now":"2026-12-26T10:00:00+09:00","now":"2026-12-24T10:00:00+09:00"}')).toEqual({ code: 0, out: ["gate stage: green"] });
  });
  it("a day whose year does not fit in four digits, at the offset of the table", () => {
    cannot(run(nightly("9999-12-31T23:59:59Z")));
    cannot(run(nightly("9999-12-31T15:00:00Z")));
    cannot(run(pr("U1", "9999-12-31T23:59:59+00:00")));
    expect(run(nightly("9999-12-31T14:59:59Z")).out[0]).toMatch(/^stage-overdue stage 0:/);
  });
  it("a stage table of two digits that the list names, with a record of another stage", () => {
    cannot(run(pr("U11"), { "plan/stage-exit.json": listOf({ "10": ["i"] }), "plan/exit-records/10.json": recordOf("1", ["i"]) }));
    expect(run(pr("U11"), { "plan/stage-exit.json": listOf({ "10": ["i"] }), ...doneOf("10") }).code).toBe(0);
  });
  describe("one line, whatever the cause", () => {
    it("an input with a key that has a line feed", () => cannot(run('{"for":"nightly","now":"2026-12-26T10:00:00+09:00","a\\nb":1}')));
    it("an input with a key that has other control characters", () => {
      for (const c of ["\\r", "\\t", "\\u0001", "\\u0085", "\\u007f", "\\u2028", "\\u2029"]) cannot(run(`{"for":"nightly","now":"2026-12-26T10:00:00+09:00","a${c}b":1}`));
    });
    it("a unit with a control character, whether the table has a row for it or not", () => {
      for (const unit of ["NO\rX", "NO\nX", "NO\u0085X", "NO\u2028X"]) {
        cannot(run(pr(unit)));
        cannot(run(pr(unit), { "arch/v3/work-units.json": JSON.stringify({ units: [{ id: unit, stage: 1 }] }) }));
      }
    });
    it("a time with a control character", () => cannot(run(nightly("2026-12-26T10:00:00+09:00\n"))));
    it("a value of a wrong type that holds a control character", () => cannot(run({ for: "a\nb", now: NOON })));
    it("a name of the list or of a record with a control character", () => {
      cannot(run(NIGHT, { "plan/stage-exit.json": listOf({ "0": ["a\nb"] }) }));
      cannot(run(NIGHT, { "plan/exit-records/0.json": recordOf("0\r", ["a"]) }));
    });
  });

  describe("the bytes of a file", () => {
    it("an input that starts with a byte order mark", () => cannot(run(`\uFEFF${JSON.stringify(NIGHT)}`)));
    it("a table of dates, a list or a record that starts with a byte order mark", () => {
      cannot(run(NIGHT, { "plan/dates.json": `\uFEFF${datesOf("2026-12-25")}` }));
      cannot(run(NIGHT, { "plan/stage-exit.json": `\uFEFF${listOf({ "0": ["i"] })}` }));
      cannot(run(NIGHT, { "plan/exit-records/0.json": `\uFEFF${recordOf("0", ["a", "b"])}` }));
    });
    it("a unit table that starts with a byte order mark", () => cannot(run(pr("U1"), { "arch/v3/work-units.json": "\uFEFF{\"units\":[]}" })));
    it("a file that is not UTF-8, even where the bad byte is inside a string that the form allows", () => {
      const withBad = (before: string, after: string): Buffer => Buffer.concat([Buffer.from(before), Buffer.from([0xc3, 0x28]), Buffer.from(after)]);
      expect(runOnDisk({})).toEqual({ code: 0, out: ["gate stage: green"] }); // the control: the same folder with good files is judged
      cannot(runOnDisk({ "plan/stage-exit.json": withBad('{"stages":[{"stage":"0","items":[{"id":"a","must":"', '"}]}]}') }));
      const [d1, d2] = datesOf("2026-12-25").split('"checkpoints":{}');
      cannot(runOnDisk({ "plan/dates.json": withBad(`${d1}"checkpoints":{"X`, `":{"due":null}}${d2}`) }));
      cannot(runOnDisk({ "plan/exit-records/0.json": withBad('{"stage":"0","commit":"' + "a".repeat(40) + '","items":[{"id":"a","evidence":"', '"}]}') }));
      cannot(runOnDisk({ "in.json": withBad('{"for":"pr","unit":"U', '","now":"2026-12-24T10:00:00+09:00"}') }));
      cannot(runOnDisk({ "in.json": JSON.stringify(pr("U0")), "arch/v3/work-units.json": withBad('{"units":[{"id":"U0x', '","stage":0}]}') }));
    });
  });

  it("prints the reason on the one line, not on the error output", () => {
    const r = run(pr("NO"));
    expect(r.out).toEqual(["gate: could not run (NO has no row in arch/v3/work-units.json)"]);
  });
});
