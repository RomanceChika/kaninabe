import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { env, repo, run, temporary } from "./support.ts";

const root = fileURLToPath(new URL("../../../..", import.meta.url));
const cli = fileURLToPath(new URL("../cli.ts", import.meta.url));
const fixture = (name: string): string => path.join(root, "tools/metrics/fixtures/stop", name);
// The tables are written here, not read from the repository: a later change of plan/dates.json does not turn these cases red.
const churn = { windowDays: 7, maxMergedContractPrs: 5, sameBoundaryChanges: 2 };
const limits = { checkpointBNotMetBy: "2026-12-27", forecastLaterThan: null, pointsStages0and1: 150, pointsPer1000LinesFirst10ModulePrs: 2.3, interfaceChange: churn };
const other = {
  offset: "+09:00",
  start: null,
  stage1Opens: "2026-12-26",
  stages: { "0": { due: "2026-12-25", lanes: 4 }, "1": { due: null, lanes: 4 }, "2": { due: null, lanes: 5 } },
  checkpoints: { A: { due: null }, B: { due: null } },
  completion: { target: null, committed: null },
  wip: { maxOpenHours: { externalReview: 48, other: 24 }, maxIdleHours: 12, maxOpen: { "0": 10, "1": 12 } },
  givenRestrictedFrom: "2026-12-25T00:00Z",
};
const table = (stop: object = {}, rest: object = {}): string => JSON.stringify({ ...other, ...rest, stop: { ...limits, ...stop } });
/** The stop values of the table of the repository when this unit was written. */
const asWritten = (): string => table({ checkpointBNotMetBy: null });

// `at` is 2026-12-27T12:00 at +09:00; a merge is written as days before it.
const AT = Date.parse("2026-12-27T03:00:00Z");
const ago = (days: number): string => new Date(AT - Math.round(days * 86_400_000)).toISOString();
type Pr = { number: number; mergedAt: string; boundaries: number[] };
const pr = (number: number, days: number, ...boundaries: number[]): Pr => ({ number, mergedAt: ago(days), boundaries: boundaries.length ? boundaries : [number] });
const measured = (over: object = {}): string => JSON.stringify({ at: ago(0), pointsStages0and1: 10, checkpointBMet: true, contractPrs: [], ...over });

const tree = (dates: string | null = table(), record = measured()) => {
  const r = repo();
  if (dates !== null) r.write("plan/dates.json", dates);
  r.write("sub/record.json", record);
  return { cwd: r.cwd, sub: path.join(r.cwd, "sub"), record: path.join(r.cwd, "sub/record.json"), write: r.write };
};
const stop = (t: ReturnType<typeof tree>, file = t.record) => run(t.cwd, "stop", file);
/** Expects `stop: true` then exactly these rows and exit 1, or the one line `stop: false` and exit 0. */
const expectRows = (r: { code: number; stdout: string }, rows: string[]): void => {
  const lines = r.stdout.split("\n");
  expect(lines.pop()).toBe("");
  expect([r.code, lines[0], lines.slice(1).sort()]).toEqual(rows.length ? [1, "stop: true", [...rows].sort()] : [0, "stop: false", []]);
};
const expectStopped = (r: { code: number; stdout: string; stderr: string }): void => {
  expect(r).toEqual({ code: 2, stdout: "", stderr: expect.stringMatching(/^metrics: .+/) });
};
const judged = (record: object, limit: object = {}, rest: object = {}) => stop(tree(table(limit, rest), measured(record)));

describe("the two fixtures", () => {
  const cases: [string, string[]][] = [
    ["over.json", ["stop-points", "stop-contract-prs", "stop-boundary 4"]],
    ["at-limits.json", []],
  ];
  it.each(cases)("%s on the stop values as written: %j (in process and as `node cli.ts`)", (name, rows) => {
    const t = tree(asWritten());
    expectRows(run(t.cwd, "stop", fixture(name)), rows);
    const child = spawnSync(process.execPath, [cli, "stop", fixture(name)], { cwd: t.cwd, env, encoding: "utf8" });
    expect(child.error).toBeUndefined();
    expectRows({ code: child.status ?? -1, stdout: child.stdout }, rows);
  });

  it("names checkpoint B on both fixtures once the table has its date (neither is met after it)", () => {
    expectRows(run(tree(table()).cwd, "stop", fixture("at-limits.json")), ["stop-checkpoint-b"]);
    expectRows(run(tree(table()).cwd, "stop", fixture("over.json")), ["stop-points", "stop-checkpoint-b", "stop-contract-prs", "stop-boundary 4"]);
  });

  it("takes every value from the table at the root of the work tree, also when started in a sub folder that holds another", () => {
    const t = tree(table({ pointsStages0and1: 149, interfaceChange: { windowDays: 7, maxMergedContractPrs: 4, sameBoundaryChanges: 1 } }));
    t.write("sub/plan/dates.json", table({ checkpointBNotMetBy: null, pointsStages0and1: 999, interfaceChange: { windowDays: 1, maxMergedContractPrs: 99, sameBoundaryChanges: 99 } }));
    const boundaries = [4, 5, 6, 7, 8].map((b) => `stop-boundary ${b}`);
    expectRows(run(t.sub, "stop", fixture("at-limits.json")), ["stop-points", "stop-checkpoint-b", "stop-contract-prs", ...boundaries]);
  });
});

it.each([["the root", "cwd", "sub/record.json"], ["a sub folder", "sub", "record.json"], ["a sibling path", "sub", "../sub/record.json"]] as const)("reads the record from a path relative to where it is started: %s", (_n, from, file) => {
  const t = tree(table(), measured({ pointsStages0and1: 999 }));
  expectRows(run(t[from], "stop", file), ["stop-points"]);
});

describe("points of stages 0 and 1", () => {
  it("passes the value of the table", () => {
    expectRows(judged({ pointsStages0and1: 150 }), []);
  });

  it("names a fraction above it, and does not round it", () => {
    expectRows(judged({ pointsStages0and1: 150.4 }), ["stop-points"]);
  });

  it("names a whole point above it", () => {
    expectRows(judged({ pointsStages0and1: 151 }), ["stop-points"]);
  });

  it("takes the value from the table", () => {
    expectRows(judged({ pointsStages0and1: 150 }, { pointsStages0and1: 149 }), ["stop-points"]);
  });
});

describe("checkpoint B", () => {
  const open = { checkpointBMet: false };

  it("is not judged while the table has no date", () => {
    expectRows(judged({ ...open, at: "2030-01-01T00:00:00Z" }, { checkpointBNotMetBy: null }), []);
  });

  it("passes on the day of the table", () => {
    expectRows(judged({ ...open, at: "2026-12-27T23:59:59+09:00" }), []);
    expectRows(judged({ ...open, at: "2026-12-26T12:00:00+09:00" }), []);
  });

  it("names the next day", () => {
    expectRows(judged({ ...open, at: "2026-12-28T00:00:00+09:00" }), ["stop-checkpoint-b"]);
  });

  it("takes the day at the offset of the table, not in UTC", () => {
    expectRows(judged({ ...open, at: "2026-12-27T15:30:00Z" }), ["stop-checkpoint-b"]);
    expectRows(judged({ ...open, at: "2026-12-28T03:00:00Z" }, {}, { offset: "-05:00" }), []);
    expectRows(judged({ ...open, at: "2026-12-27T18:45:00Z" }, {}, { offset: "+05:30" }), ["stop-checkpoint-b"]);
    expectRows(judged({ ...open, at: "9999-12-31T23:00:00Z" }), ["stop-checkpoint-b"]);
  });

  it("is not named once it is met", () => {
    expectRows(judged({ checkpointBMet: true, at: "2026-12-29T00:00:00+09:00" }), []);
  });
});

describe("contract pull requests merged within the window", () => {
  const each = (...days: number[]): { contractPrs: Pr[] } => ({ contractPrs: days.map((d, i) => pr(i + 1, d)) });

  it("passes the count of the table", () => {
    expectRows(judged(each(6.9, 5, 4, 3, 0)), []);
  });

  it("names one more", () => {
    expectRows(judged(each(6.9, 5, 4, 3, 2, 0)), ["stop-contract-prs"]);
  });

  it("does not count merges that no window holds together", () => {
    expectRows(judged(each(20, 16, 12, 8, 4, 0)), []);
  });

  it("names a window anywhere in the record, not only the one that ends at its time", () => {
    expectRows(judged(each(90, 65, 64, 63, 62, 61, 60, 30, 0)), ["stop-contract-prs"]);
  });

  it("names it in whatever order the pull requests are written", () => {
    expectRows(judged(each(60, 0, 61, 62, 30, 63, 64, 65)), ["stop-contract-prs"]);
    expectRows(judged(each(0, 4, 8, 12, 16, 20)), []);
  });

  it("takes the length of the window from the table", () => {
    const six = each(10, 8, 6, 4, 2, 0);
    expectRows(judged(six), []);
    expectRows(judged(six, { interfaceChange: { ...churn, windowDays: 11 } }), ["stop-contract-prs"]);
    expectRows(judged(each(6, 5, 4, 3, 2, 0), { interfaceChange: { ...churn, windowDays: 3 } }), []);
  });

  it("does not hold two merges exactly the window apart in one window", () => {
    expectRows(judged(each(7, 5, 4, 3, 2, 0)), []);
    expectRows(judged(each(6.99, 5, 4, 3, 2, 0)), ["stop-contract-prs"]);
  });

  it("takes the count from the table", () => {
    expectRows(judged(each(2, 0), { interfaceChange: { ...churn, maxMergedContractPrs: 1 } }), ["stop-contract-prs"]);
  });
});

describe("a boundary changed again", () => {
  it("names each boundary that two pull requests change, however far apart", () => {
    const contractPrs = [pr(1, 90, 3, 12), pr(2, 40, 7), pr(3, 0, 12, 3), pr(4, 20, 3)];
    expectRows(judged({ contractPrs }), ["stop-boundary 3", "stop-boundary 12"]);
  });

  it("names a boundary changed more often than the table asks, and one changed exactly that often when it asks for three", () => {
    const three = { interfaceChange: { ...churn, sameBoundaryChanges: 3 } };
    expectRows(judged({ contractPrs: [pr(1, 9, 3), pr(2, 5, 3), pr(3, 0, 3)] }, three), ["stop-boundary 3"]);
  });

  it("passes one change of each boundary", () => {
    expectRows(judged({ contractPrs: [pr(1, 9, 3), pr(2, 0, 4)] }), []);
  });

  it("passes two changes when the table asks for three", () => {
    const contractPrs = [pr(1, 9, 3), pr(2, 0, 3)];
    expectRows(judged({ contractPrs }, { interfaceChange: { ...churn, sameBoundaryChanges: 3 } }), []);
  });
});

it("names every value that is met at once", () => {
  const contractPrs = [pr(1, 5, 2), pr(2, 4, 2), pr(3, 3), pr(4, 2), pr(5, 1), pr(6, 0)];
  const record = { at: "2026-12-28T12:00:00+09:00", pointsStages0and1: 200, checkpointBMet: false, contractPrs };
  expectRows(judged(record), ["stop-points", "stop-checkpoint-b", "stop-contract-prs", "stop-boundary 2"]);
});

describe("stops with exit 2 and nothing on stdout", () => {
  type Draft = Record<string, unknown>;
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
  const prOf = (r: Draft, index: number): Record<string, unknown> => {
    const list = r.contractPrs;
    const found: unknown = Array.isArray(list) ? list[index] : undefined;
    if (!isRecord(found)) throw new Error(`no pull request ${index}`);
    return found;
  };
  const bad = (change: (record: Draft) => unknown): string => {
    const record: Draft = JSON.parse(measured({ contractPrs: [pr(1, 2), pr(2, 1)] }));
    change(record);
    return JSON.stringify(record);
  };
  const records: [string, string][] = [
    ["points are missing", bad((r) => delete r.pointsStages0and1)],
    ["points are negative", bad((r) => (r.pointsStages0and1 = -1))],
    ["points are null", bad((r) => (r.pointsStages0and1 = null))],
    ["checkpoint B is not said", bad((r) => delete r.checkpointBMet)],
    ["time is missing", bad((r) => delete r.at)],
    ["time has no offset", bad((r) => (r.at = "2026-12-27T12:00:00"))],
    ["pull requests are missing", bad((r) => delete r.contractPrs)],
    ["pull request has no merge time", bad((r) => delete prOf(r, 0).mergedAt)],
    ["pull request has no boundaries", bad((r) => delete prOf(r, 0).boundaries)],
    ["pull request is merged after the record", bad((r) => (prOf(r, 1).mergedAt = ago(-1)))],
    ["pull request names no boundary", bad((r) => (prOf(r, 0).boundaries = []))],
    ["pull request names a boundary twice", bad((r) => (prOf(r, 0).boundaries = [3, 3]))],
    ["number is repeated", bad((r) => (prOf(r, 1).number = 1))],
    ["key is not one the record names", bad((r) => (r.extra = 1))],
    ["pull request has a key the record does not name", bad((r) => Object.assign(prOf(r, 0), { extra: 1 }))],
    ["checkpoint B is the text false", bad((r) => Object.assign(r, { checkpointBMet: "false" }))],
    ["pull request number is text", bad((r) => Object.assign(prOf(r, 0), { number: "1" }))],
    ["pull request number is zero", bad((r) => (prOf(r, 0).number = 0))],
    ["pull request number is fractional", bad((r) => (prOf(r, 0).number = 1.5))],
    ["boundary is fractional", bad((r) => (prOf(r, 0).boundaries = [3.5]))],
    ["boundary is text", bad((r) => Object.assign(prOf(r, 0), { boundaries: ["3"] }))],
    ["time is a day that does not exist", bad((r) => Object.assign(r, { at: "2026-02-30T00:00:00Z", contractPrs: [] }))],
    ["merge time is a day that does not exist", bad((r) => (prOf(r, 0).mergedAt = "2026-02-30T00:00:00Z"))],
    ["merge time has no offset", bad((r) => (prOf(r, 0).mergedAt = "2026-12-26T12:00:00"))],
    ["text is not JSON", "{"],
    ["text is empty", ""],
    ["text begins with a byte order mark", `\uFEFF${measured()}`],
  ];

  it.each(records)("a record whose %s", (_name, text) => {
    expectStopped(stop(tree(table(), text)));
  });

  it("does not stop on the same record when it is right", () => {
    expectRows(stop(tree(table(), bad(() => {}))), []);
  });

  it("reads a key written twice by its last value", () => {
    expectRows(stop(tree(table(), '{"at":"2026-12-27T12:00:00+09:00","pointsStages0and1":999,"pointsStages0and1":10,"checkpointBMet":true,"contractPrs":[]}')), []);
  });

  it("stops when the record file is absent", () => {
    const t = tree();
    expectStopped(stop(t, path.join(t.cwd, "absent.json")));
  });

  it("stops when the record file is not UTF-8", () => {
    const t = tree();
    writeFileSync(path.join(t.sub, "latin.json"), Buffer.concat([Buffer.from('{"at":"'), Buffer.from([0xff]), Buffer.from(`","at":"2026-12-27T12:00:00+09:00","pointsStages0and1":10,"checkpointBMet":true,"contractPrs":[]}`)]));
    expectStopped(stop(t, path.join(t.sub, "latin.json")));
  });

  it("stops when the record file is a folder", () => {
    const t = tree();
    expectStopped(stop(t, t.sub));
  });

  it.each([
    ["absent", null],
    ["not JSON", "{"],
    ["outside the schema", "{}"],
  ])("stops, with no default values, when the dates table is %s", (_name, dates) => {
    expectStopped(run(tree(dates).cwd, "stop", fixture("over.json")));
  });

  it("stops outside a git work tree", () => {
    expectStopped(run(temporary(), "stop", fixture("over.json")));
  });
});
