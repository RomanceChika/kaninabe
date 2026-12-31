import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { env, repo, run, temporary } from "./support.ts";

const root = fileURLToPath(new URL("../../../..", import.meta.url));
const cli = fileURLToPath(new URL("../cli.ts", import.meta.url));
const fixture = (name: string): string => path.join(root, "tools/metrics/fixtures/open-prs", name);
const limits = { maxOpenHours: { externalReview: 48, other: 24 }, maxIdleHours: 12, maxOpen: { "0": 10, "1": 12 } };
const table = (wip: unknown = limits): string => JSON.stringify({ ...JSON.parse(readFileSync(path.join(root, "plan/dates.json"), "utf8")), wip });

// "The present" is the `at` of a list; the hours below are hours before it.
const AT = Date.parse("2026-12-23T03:00:00Z");
const ago = (hours: number): string => new Date(AT - Math.round(hours * 3_600_000)).toISOString();
type Pr = Record<string, unknown>;
const pr = (number: number, open: number, idle: number, externalReview = false): Pr => ({ number, openedAt: ago(open), lastActivityAt: ago(idle), externalReview });
const good = (): { at: unknown; prs: Pr[] } => ({ at: ago(0), prs: [pr(1, 3, 3, true), pr(2, 3, 0)] });

/** A work tree holding `plan/dates.json` (none when `null`) and the list text; the paths to start from. */
const tree = (dates: string | null = table(), list = JSON.stringify(good())) => {
  const r = repo();
  if (dates !== null) r.write("plan/dates.json", dates);
  r.write("sub/list.json", list);
  return { cwd: r.cwd, sub: path.join(r.cwd, "sub"), list: path.join(r.cwd, "sub/list.json"), write: r.write };
};

/** Expects the exit code and exactly these (rule, number) rows, each line of the form `rule number` then the end or `:`. */
const expectRows = (r: { code: number; stdout: string }, code: number, rows: string[]): void => {
  expect(r.code).toBe(code);
  const lines = r.stdout === "" ? [] : r.stdout.split("\n");
  if (lines.length) expect(lines.pop()).toBe("");
  const got = lines.map((l) => { const m = /^([a-z-]+) ([0-9]+)(:|$)/.exec(l); expect(m, l).not.toBeNull(); return `${m?.[1]} ${m?.[2]}`; });
  expect(got.sort()).toEqual([...rows].sort());
};
const expectStopped = (r: { code: number; stdout: string; stderr: string }): void => {
  expect(r).toEqual({ code: 2, stdout: "", stderr: expect.stringMatching(/^metrics: .+/) });
};
const wip = (t: ReturnType<typeof tree>, stage = "0", list = t.list) => run(t.cwd, "wip", list, stage);
const listed = (prs: Pr[], at: unknown = ago(0)) => JSON.stringify({ at, prs });

describe("calendar dates in the wip CLI", () => {
  it.each([
    ["0000-02-29T00:00:00Z", 0],
    ["0000-02-29T23:59:59.123-03:00", 0],
    ["0000-02-30T00:00:00Z", 2],
    ["0001-02-29T00:00:00Z", 2],
    ["1900-02-29T00:00:00Z", 2],
    ["2000-02-29T00:00:00Z", 0],
  ] as const)("at %s exits with %i", (at, code) => {
    const t = tree(table(), listed([], at));
    const child = spawnSync(process.execPath, [cli, "wip", t.list, "0"], { cwd: t.cwd, env, encoding: "utf8" });
    expect(child.error).toBeUndefined();
    expect(child.status).toBe(code);
    expect(child.stdout).toBe("");
    expect(child.stderr).toBe(code === 0 ? "" : "metrics: cannot read the list, or it is not of the agreed form\n");
  });
});

describe("the three fixtures (brief 8, conditions 1 to 4)", () => {
  const cases: [string, string, number, string[]][] = [
    ["over-hours.json", "0", 1, ["wip-idle-hours 2", "wip-open-hours 1"]],
    ["within-hours.json", "0", 0, []],
    ["over-count.json", "0", 1, ["wip-open-count 11"]],
    ["over-count.json", "1", 0, []],
  ];
  it.each(cases)("%s at stage %s: exit %i, rows %j (in process and as `node cli.ts`)", (name, stage, code, rows) => {
    const t = tree(readFileSync(path.join(root, "plan/dates.json"), "utf8"));
    expectRows(run(t.cwd, "wip", fixture(name), stage), code, rows);
    const child = spawnSync(process.execPath, [cli, "wip", fixture(name), stage], { cwd: t.cwd, env, encoding: "utf8" });
    expect(child.error).toBeUndefined();
    expectRows({ code: child.status ?? -1, stdout: child.stdout }, code, rows);
  });

  it("have the hours and counts the brief fixes", () => {
    const read = (name: string) => z.object({ at: z.string(), prs: z.array(z.record(z.string(), z.unknown())) }).parse(JSON.parse(readFileSync(fixture(name), "utf8")));
    const hours = (l: { at: string }, t: unknown) => (Date.parse(l.at) - Date.parse(String(t))) / 3_600_000;
    const summary = (name: string) => { const l = read(name); return l.prs.map((p) => [p.number, hours(l, p.openedAt), hours(l, p.lastActivityAt), p.externalReview]); };
    expect(summary("over-hours.json")).toEqual([[1, 49, 1, true], [2, 20, 13, false]]);
    expect(summary("within-hours.json")).toEqual([[1, 47, 1, true], [2, 20, 11, false]]);
    expect(read("over-count.json").prs).toHaveLength(11);
    expect(summary("over-count.json").every(([, open, idle, ext]) => open === 5 && idle === 2 && ext === false)).toBe(true);
  });
});

describe("limits come from the table at the root of the work tree (condition 5)", () => {
  it("uses the table's values, and the table at the root even when started in a sub folder that holds another", () => {
    const t = tree(table({ maxOpenHours: { externalReview: 46, other: 10 }, maxIdleHours: 10, maxOpen: { "0": 1 } }));
    t.write("sub/plan/dates.json", table({ maxOpenHours: { externalReview: 999, other: 999 }, maxIdleHours: 999, maxOpen: { "0": 99 } }));
    const within = fixture("within-hours.json");
    expectRows(run(t.sub, "wip", within, "0"), 1, ["wip-idle-hours 2", "wip-open-count 2", "wip-open-hours 1", "wip-open-hours 2"]);
  });
});

describe("the limits are exclusive and time is not rounded (conditions 9, 10)", () => {
  const ms = 1 / 3_600_000;
  it("passes a list exactly at every limit: 48 h with a review, 24 h without, 12 h idle, 10 pull requests", () => {
    const t = tree(table(), listed([pr(1, 48, 12, true), ...Array.from({ length: 9 }, (_, i) => pr(i + 2, 24, 12))]));
    expectRows(wip(t), 0, []);
  });
  it("names the first and a later pull request, each by its own limit, one minute over", () => {
    const m = 1 / 60;
    const t = tree(table(), listed([pr(7, 24 + m, 1), pr(8, 24 + m, 12 + m, true), pr(9, 48 + m, 12 + m, true)]));
    expectRows(wip(t), 1, ["wip-idle-hours 8", "wip-idle-hours 9", "wip-open-hours 7", "wip-open-hours 9"]);
  });
  it.each([["open", pr(1, 24 + ms, 1)], ["idle", pr(1, 13, 12 + ms)]])("names one millisecond over the %s limit", (rule, p) => {
    expectRows(wip(tree(table(), listed([p]))), 1, [`wip-${rule}-hours 1`]);
  });
  it.each([[0.00000025, "2026-12-23T02:59:59.999Z", 1], [1.13, "2026-12-23T01:52:12.000Z", 0], [1.13, "2026-12-23T01:52:11.999Z", 1]])("compares elapsed milliseconds with a fractional limit of %s h: %s is named %i times", (h, t, n) => {
    expectRows(wip(tree(table({ ...limits, maxOpenHours: { externalReview: h, other: h }, maxIdleHours: h }), listed([true, false].map((e, i) => ({ ...pr(i + 1, 0, 0, e), openedAt: t, lastActivityAt: t })), "2026-12-23T03:00:00.000Z"))), n, n ? ["wip-idle-hours 1", "wip-idle-hours 2", "wip-open-hours 1", "wip-open-hours 2"] : []);
  });
  it("counts the list, not the number of a pull request, and uses the limit of the stage given", () => {
    const many = (n: number) => listed(Array.from({ length: n }, (_, i) => pr(500 + i, 3, 3)));
    expectRows(wip(tree(table(), many(11))), 1, ["wip-open-count 11"]);
    expectRows(wip(tree(table(), many(11)), "1"), 0, []);
    expectRows(wip(tree(table(), many(13)), "1"), 1, ["wip-open-count 13"]);
  });
  it("takes the limit of the stage from the table, not from a stage the source knows", () => {
    const dates = table({ ...limits, maxOpen: { "0": 1, "1": 1, "2": 1 } });
    const many = (n: number) => listed(Array.from({ length: n }, (_, i) => pr(i + 1, 3, 3)));
    for (const stage of ["0", "1", "2"]) {
      expectRows(wip(tree(dates, many(1)), stage), 0, []);
      expectRows(wip(tree(dates, many(3)), stage), 1, ["wip-open-count 3"]);
    }
  });
  it("compares instants, whatever offsets the times are written with", () => {
    // at = 03:00Z. The first: open 23 h, idle 0. The second: open 4.5 h (22:30Z), idle 4 h (23:00Z), opened before its last activity.
    const l = { at: "2026-12-23T12:00:00+09:00", prs: [{ ...pr(1, 23, 0), openedAt: "2026-12-22T04:00:00Z", lastActivityAt: "2026-12-23T13:00:00+10:00" }, { ...pr(2, 0, 0), openedAt: "2026-12-23T07:30:00+09:00", lastActivityAt: "2026-12-22T23:00:00Z" }] };
    expectRows(wip(tree(table(), JSON.stringify(l))), 0, []);
  });
  it("does not cut the time to whole seconds: 0.8 s under the limit passes, 0.8 s over is named", () => {
    const at = "2026-12-23T03:00:00.900Z";
    expectRows(wip(tree(table(), listed([{ ...pr(1, 0, 0), openedAt: "2026-12-22T03:00:00.100Z", lastActivityAt: at }], at))), 1, ["wip-open-hours 1"]);
    const early = "2026-12-23T03:00:00.100Z";
    expectRows(wip(tree(table(), listed([{ ...pr(1, 0, 0), openedAt: "2026-12-22T03:00:00.900Z", lastActivityAt: early }], early))), 0, []);
    const idle = "2026-12-22T15:00:00.100Z"; // 12 h 0.8 s before `at`: open 12.0002 h is under 24, idle is over 12 h
    expectRows(wip(tree(table(), listed([{ ...pr(1, 0, 0), openedAt: idle, lastActivityAt: idle, externalReview: false }], at))), 1, ["wip-idle-hours 1"]);
    const inSecond = "2026-12-22T15:00:00.900Z"; // idle 12 h - 0.8 s and open 11 h 59 m 59.2 s: neither is over
    expectRows(wip(tree(table(), listed([{ ...pr(1, 0, 0), openedAt: inSecond, lastActivityAt: inSecond }], "2026-12-23T03:00:00.100Z"))), 0, []);
  });
  it("accepts an empty list and equal times", () => {
    expectRows(wip(tree(table(), listed([]))), 0, []);
    expectRows(wip(tree(table(), listed([pr(1, 0, 0)]))), 0, []);
  });
  it.each([["the root", "cwd", "sub/list.json"], ["a sub folder", "sub", "list.json"], ["a sibling path", "sub", "../sub/list.json"], ["an absolute path", "sub", null]] as const)("reads the list from a path relative to where it is started: %s", (_n, from, file) => {
    const t = tree();
    expectRows(run(t[from], "wip", file ?? t.list, "0"), 0, []);
  });
});

describe("stops with exit 2 and nothing on stdout: a list of another form, a stage or dates table that cannot be used, no work tree (conditions 6 to 8, the inputs left to the implementer)", () => {
  const bad = (f: (l: { at: unknown; prs: Pr[] }) => unknown): string => { const l = good(); f(l); return JSON.stringify(l); };
  const prOf = (l: { prs: Pr[] }, index: number): Pr => {
    const found = l.prs[index];
    if (found === undefined) throw new Error(`no pull request ${index}`);
    return found;
  };
  const badRaw = (f: (l: Record<string, unknown>) => unknown): string => { const l: Record<string, unknown> = { ...good() }; f(l); return JSON.stringify(l); };
  const lists: [string, string][] = [
    ["externalReview missing", bad((l) => delete l.prs[0]?.externalReview)],
    ["externalReview not a boolean", bad((l) => { prOf(l, 0).externalReview = "true"; })],
    ["number repeated", bad((l) => { prOf(l, 1).number = 1; })],
    ...[0, -1, 1.5, "3", null].map((n): [string, string] => [`number ${JSON.stringify(n)}`, bad((l) => { prOf(l, 0).number = n; })]),
    ["number missing", bad((l) => delete l.prs[0]?.number)],
    ["openedAt after lastActivityAt", bad((l) => { prOf(l, 0).lastActivityAt = ago(4); })],
    ["lastActivityAt after at", bad((l) => { prOf(l, 0).lastActivityAt = ago(-1); })],
    ["a later pull request's openedAt 1 ms after its lastActivityAt", bad((l) => { prOf(l, 1).openedAt = ago(1); prOf(l, 1).lastActivityAt = ago(1 + 1 / 3_600_000); })],
    ["a later pull request's lastActivityAt after at", bad((l) => { prOf(l, 1).lastActivityAt = ago(-1); })],
    ["a later pull request's openedAt 0.8 s after its lastActivityAt, in one second", bad((l) => { prOf(l, 1).openedAt = "2026-12-23T02:00:00.900Z"; prOf(l, 1).lastActivityAt = "2026-12-23T02:00:00.100Z"; })],
    ["a later pull request's lastActivityAt 0.8 s after at, in one second", bad((l) => { l.at = "2026-12-23T03:00:00.100Z"; prOf(l, 1).lastActivityAt = "2026-12-23T03:00:00.900Z"; })],
    ["openedAt missing", bad((l) => delete l.prs[0]?.openedAt)],
    ["lastActivityAt missing", bad((l) => delete l.prs[0]?.lastActivityAt)],
    ["openedAt without offset", bad((l) => { prOf(l, 0).openedAt = "2026-12-22T00:00:00"; })],
    ["lastActivityAt without offset", bad((l) => { prOf(l, 0).lastActivityAt = "2026-12-23T00:00:00"; })],
    ["at without offset", bad((l) => { l.at = "2026-12-23T12:00:00"; })],
    ["at a date only", bad((l) => { l.at = "2026-12-24"; })],
    ["at not a time", bad((l) => { l.at = "yesterday"; })],
    ["at impossible day", bad((l) => { l.at = "2027-02-30T00:00:00Z"; })],
    ["at a number", bad((l) => { l.at = 1; })],
    ["at missing", badRaw((l) => delete l.at)],
    ["prs missing", badRaw((l) => delete l.prs)],
    ["prs an object", badRaw((l) => { l.prs = {}; })],
    ["a pull request null", badRaw((l) => { l.prs = [null, pr(2, 3, 0)]; })],
    ["a key the list does not name", badRaw((l) => { l.extra = 1; })],
    ["a key a pull request does not name", bad((l) => { prOf(l, 0).title = "x"; })],
    ["the list an array", "[]"],
    ["the list null", "null"],
    ["not JSON", "{"],
    ["empty", ""],
  ];
  it.each(lists)("a list whose %s", (_name, text) => expectStopped(wip(tree(table(), text))));
  it("does not stop on the same list when it is right", () => expectRows(wip(tree()), 0, []));
  it("stops when the list file is absent or is a folder", () => {
    const t = tree();
    expectStopped(wip(t, "0", path.join(t.cwd, "absent.json")));
    expectStopped(wip(t, "0", t.sub));
  });
  it.each(["2", "01", "", "abc", "constructor", "__proto__", "toString"])("stops when the table has no stage %j in maxOpen", (stage) => {
    expectStopped(wip(tree(), stage));
  });
  it.each([["absent", null], ["not JSON", "{"], ["outside the schema", "{}"], ["wip missing", JSON.stringify({ ...JSON.parse(table()), wip: undefined })]])("stops, with no default limits, when the dates table is %s", (_n, dates) => {
    expectStopped(run(tree(dates).cwd, "wip", fixture("over-hours.json"), "0"));
  });
  it("stops outside a git work tree", () => expectStopped(run(temporary(), "wip", fixture("over-hours.json"), "0")));
});
