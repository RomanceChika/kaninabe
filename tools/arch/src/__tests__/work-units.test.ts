import { describe, expect, it } from "vitest";
import { judgeWorkUnits, workUnitsSchema } from "../work-units.ts";
import type { UnitFinding, WorkUnits } from "../work-units.ts";
import { architecture } from "./fixtures.ts";

type Row = WorkUnits["units"][number];

/** A correct row: release 3.0, size class normal, a place of the tree, nothing in the way. */
const row = (id: string, over: Partial<Row> = {}): Row => ({
  id,
  release: "3.0",
  stage: 0,
  kind: "stopper",
  place: "tools/arch",
  code: 10,
  tests: 10,
  carried: 0,
  docs: 0,
  deps: [],
  sizeClass: "normal",
  ...over,
});

const table = (units: Row[]): WorkUnits => ({ rule: "a rule", otherPlaces: ["tools/arch", "docs/rules"], units });

const withRiders = (rows: { row: string; host: string }[]) => ({
  ...architecture,
  gate: { ...architecture.gate, riders: { ...architecture.gate.riders, rows: rows.map((r) => ({ ...r, stage: 0 })) } },
});

/** What the judge says about a table, as `<id> <unit>` (one per finding), with no rider row unless one is given. */
const said = (units: Row[], riders: { row: string; host: string }[] = []): string[] =>
  judgeWorkUnits(table(units), withRiders(riders)).map((f: UnitFinding) => `${f.id} ${f.unit}`);

const SIZE = 1800;
const FIRST = [row("A"), row("B", { deps: ["A"] })];

describe("arch work-units: a correct table", () => {
  it("says nothing, whatever the order of the rows", () => {
    expect(said(FIRST)).toEqual([]);
    expect(said([...FIRST].reverse())).toEqual([]);
  });
});

describe("unit-duplicate", () => {
  it("names an id that two rows share, once", () => {
    expect(said([row("A"), row("A", { code: 20 })])).toEqual(["unit-duplicate A"]);
  });
  it("control: two rows with two ids", () => {
    expect(said([row("A"), row("A2")])).toEqual([]);
  });
});

describe("unit-cycle", () => {
  it("names a row that depends on itself", () => {
    expect(said([row("A", { deps: ["A"] })])).toEqual(["unit-cycle A"]);
  });
  it("names every row on a cycle, once each, and not a row that only depends on the cycle", () => {
    const units = [row("A", { deps: ["C"] }), row("B", { deps: ["A"] }), row("C", { deps: ["B"] }), row("D", { deps: ["A"] })];
    expect(said(units).filter((l) => l.startsWith("unit-cycle")).sort()).toEqual(["unit-cycle A", "unit-cycle B", "unit-cycle C"]);
  });
  it("names every row of a cycle that branches and joins again", () => {
    const units = [row("A", { deps: ["B", "C"] }), row("B", { deps: ["D"] }), row("C", { deps: ["D"] }), row("D", { deps: ["A"] })];
    expect(said(units).filter((l) => l.startsWith("unit-cycle")).sort()).toEqual(["unit-cycle A", "unit-cycle B", "unit-cycle C", "unit-cycle D"]);
  });
  it("names a row whose first dep leads nowhere and whose second is itself", () => {
    expect(said([row("X0"), row("A", { deps: ["X0", "A"] })])).toEqual(["unit-cycle A"]);
  });
  it("names a row whose closing dep stands between two deps that lead nowhere", () => {
    expect(said([row("X0"), row("X1"), row("A", { deps: ["X0", "A", "X1"] })])).toEqual(["unit-cycle A"]);
  });
  it("control: the same rows with the closing dep removed", () => {
    expect(said([row("A", { deps: ["B", "C"] }), row("B", { deps: ["D"] }), row("C", { deps: ["D"] }), row("D")])).toEqual([]);
  });
});

describe("pr-cycle", () => {
  /** Row B-01 lands in the PR of E-02; row B-03 is a PR of its own and depends on B-01. */
  const base = [row("E-02"), row("B-01", { host: "E-02" }), row("B-03", { deps: ["B-01"] })];
  it("control: PR B-03 depends on PR E-02 only", () => {
    expect(said(base)).toEqual([]);
  });
  it("names the two PRs, and no row, when the rows have no cycle and the PRs do (a dep that points at a hosted row)", () => {
    const units = base.map((u) => (u.id === "E-02" ? { ...u, deps: ["B-03"] } : u));
    expect(said(units).sort()).toEqual(["pr-cycle B-03", "pr-cycle E-02"]);
  });
  it("names a PR whose row depends on a row that lands in an earlier PR of the cycle, not the PR that only depends on it", () => {
    const units = [row("A", { deps: ["C"] }), row("B", { deps: ["A"] }), row("C", { deps: ["B"] }), row("D", { host: "A", deps: ["B"] }), row("E", { deps: ["A"] })];
    expect(said(units).filter((l) => l.startsWith("pr-cycle")).sort()).toEqual(["pr-cycle A", "pr-cycle B", "pr-cycle C"]);
  });
  it("names the two PRs of a PR cycle that a hosted row closes, and no row, when the rows have no cycle", () => {
    expect(said([row("A"), row("B", { host: "A", deps: ["C"] }), row("C", { deps: ["A"] })]).sort()).toEqual(["pr-cycle A", "pr-cycle C"]);
  });
  it("names the two PRs of a PR cycle that a hosted row closes with a dep between two that lead nowhere", () => {
    const units = [row("X0"), row("X1"), row("A"), row("B", { host: "A", deps: ["X0", "C", "X1"] }), row("C", { deps: ["A"] })];
    expect(said(units).sort()).toEqual(["pr-cycle A", "pr-cycle C"]);
  });
  it("reads a row through two hosts (C in the PR of B, B in the PR of A) when it closes a PR cycle", () => {
    const units = [row("A"), row("B", { host: "A" }), row("C", { host: "B", deps: ["D"] }), row("D", { deps: ["A"] })];
    expect(said(units).sort()).toEqual(["pr-cycle A", "pr-cycle D"]);
  });
  it("reads a dep on a row that lands through two hosts when it closes a PR cycle", () => {
    const units = [row("A", { deps: ["D"] }), row("B", { host: "A" }), row("C", { host: "B" }), row("D", { deps: ["C"] })];
    expect(said(units).sort()).toEqual(["pr-cycle A", "pr-cycle D"]);
  });
  it("does not count a dep between two rows of one PR as an edge", () => {
    expect(said([row("A"), row("B", { host: "A", deps: ["A"] }), row("C", { host: "A", deps: ["B"] })])).toEqual([]);
  });
  it("leaves out of the PR graph a row whose host is missing", () => {
    expect(said([row("A", { deps: ["B"] }), row("B", { host: "X", deps: ["A"] })])).toEqual(["unit-cycle A", "unit-cycle B", "unit-host-missing B"]);
  });
});

describe("unit-dep-missing", () => {
  it("names the row that has the dep, with the dep in the message", () => {
    const [f] = judgeWorkUnits(table([row("A", { deps: ["X"] })]), withRiders([]));
    expect(f).toEqual({ id: "unit-dep-missing", unit: "A", message: "X" });
  });
  it("gives one finding for each missing dep of a row, and one for a dep that is listed twice", () => {
    expect(said([row("A", { deps: ["X", "Y", "X"] })])).toEqual(["unit-dep-missing A", "unit-dep-missing A"]);
  });
});

describe("unit-host-missing", () => {
  it("names the row that has the host", () => {
    expect(said([row("A", { host: "X" })])).toEqual(["unit-host-missing A"]);
  });
  it("names only the row whose host is missing, not a row that has that row for its host", () => {
    expect(said([row("B", { host: "X" }), row("C", { host: "B" })])).toEqual(["unit-host-missing B"]);
  });
  it("control: a host that is a row", () => {
    expect(said([row("A"), row("B", { host: "A" })])).toEqual([]);
  });
});

describe("host-cycle", () => {
  it("names each row of hosts that run round in a circle, and each row that leads into it", () => {
    expect(said([row("A", { host: "B" }), row("B", { host: "A" }), row("C", { host: "A" })])).toEqual(["host-cycle A", "host-cycle B", "host-cycle C"]);
    expect(said([row("A", { host: "A" })])).toEqual(["host-cycle A"]);
  });
  it("counts a row in a PR through the host of its host", () => {
    const units = [row("A", { code: SIZE - 30 }), row("B", { host: "A" }), row("C", { host: "B", code: 1, tests: 0 })];
    expect(said(units)).toEqual(["pr-size A"]);
    expect(said(units.slice(0, 2))).toEqual([]);
  });
});

describe("unit-place-missing", () => {
  it("names a place that is neither of the tree nor in otherPlaces", () => {
    expect(said([row("A", { place: "tools/none" })])).toEqual(["unit-place-missing A"]);
  });
  it("accepts a module, a unit of a module and a place of otherPlaces", () => {
    expect(said([row("A", { place: "contract" }), row("B", { place: "base/findings" }), row("C", { place: "docs/rules" })])).toEqual([]);
  });
  it("judges each place of `a + b`, so that only the place after the first can be missing", () => {
    expect(said([row("A", { place: "tools/arch + contract" })])).toEqual([]);
    expect(said([row("A", { place: "tools/arch + tools/none" })])).toEqual(["unit-place-missing A"]);
    expect(said([row("A", { place: "tools/none + docs/nowhere" })])).toEqual(["unit-place-missing A", "unit-place-missing A"]);
  });
  it("names a module unit that the module does not have", () => {
    expect(said([row("A", { place: "base/nothing" })])).toEqual(["unit-place-missing A"]);
  });
});

describe("pr-size", () => {
  const big = (code: number, over: Partial<Row> = {}): Row => row("A", { code, tests: 100, ...over });
  it("is silent at exactly 1,800 code and test lines and names the row at 1,801", () => {
    expect(said([big(SIZE - 100)])).toEqual([]);
    expect(said([big(SIZE - 99)])).toEqual(["pr-size A"]);
  });
  it("counts tests and code, not docs", () => {
    expect(said([big(SIZE - 100, { docs: 5000 })])).toEqual([]);
    expect(said([row("A", { code: 0, tests: SIZE + 1 })])).toEqual(["pr-size A"]);
    expect(said([row("A", { code: SIZE + 1, tests: 0 })])).toEqual(["pr-size A"]);
  });
  it("adds the rows that a row hosts, and names the host-less row, not the hosted one", () => {
    expect(said([row("A", { code: 80, tests: 100 }), row("B", { host: "A", code: SIZE - 180, tests: 0 })])).toEqual([]);
    expect(said([row("A", { code: 80, tests: 100 }), row("B", { host: "A", code: SIZE - 179, tests: 0 })])).toEqual(["pr-size A"]);
  });
  it("counts the lines of a hosted row even when the row has splitDue or a size class other than normal", () => {
    const host = row("A", { code: 80, tests: 100 });
    expect(said([host, row("B", { host: "A", code: 1621, tests: 0, splitDue: "BR-1" })])).toEqual(["pr-size A"]);
    expect(said([host, row("B", { host: "A", code: 1621, tests: 0, sizeClass: "documents" })])).toEqual(["pr-size A"]);
    expect(said([host, row("B", { host: "A", code: 1620, tests: 0, sizeClass: "documents" })])).toEqual([]);
  });
  it("does not count a hosted row for a PR of its own", () => {
    expect(said([row("A"), row("B", { host: "A", code: SIZE + 1 })])).toEqual(["pr-size A"]);
  });
  it("exempts a row with splitDue, a row of release 3.1 and a size class other than normal", () => {
    expect(said([big(SIZE, { splitDue: "BR-1" })])).toEqual([]);
    expect(said([big(SIZE, { release: "3.1" })])).toEqual([]);
    expect(said([big(SIZE, { sizeClass: "documents" })])).toEqual([]);
    expect(said([big(SIZE, { sizeClass: "carry" })])).toEqual([]);
    expect(said([big(SIZE, { sizeClass: "data" })])).toEqual([]);
    expect(said([big(SIZE)])).toEqual(["pr-size A"]);
  });
});

describe("rider-host and rider-row-missing", () => {
  const units = [row("A"), row("B", { host: "A" })];
  it("control: the rider names the host of its row", () => {
    expect(said(units, [{ row: "B", host: "A" }])).toEqual([]);
  });
  it("names the rider when the host differs, also when the row has no host", () => {
    expect(said(units, [{ row: "B", host: "B" }])).toEqual(["rider-host B"]);
    expect(said(units, [{ row: "A", host: "A" }])).toEqual(["rider-host A"]);
  });
  it("names the rider that has no row, with another id than a rider of a wrong host", () => {
    expect(said(units, [{ row: "Z", host: "A" }])).toEqual(["rider-row-missing Z"]);
  });
  it("is silent about a row with a host that no rider names", () => {
    expect(said(units, [])).toEqual([]);
  });
});

describe("the table schema", () => {
  const good = { rule: "r", otherPlaces: [], units: [row("A")] };
  it("takes a correct table", () => {
    expect(workUnitsSchema.safeParse(good).success).toBe(true);
  });
  it("refuses an unknown field, a wrong type, a negative count, a malformed release and a missing field", () => {
    const bad = (over: object): boolean => workUnitsSchema.safeParse({ ...good, units: [{ ...row("A"), ...over }] }).success;
    expect(bad({ extra: 1 })).toBe(false);
    expect(bad({ code: "10" })).toBe(false);
    expect(bad({ tests: -1 })).toBe(false);
    expect(bad({ release: "3" })).toBe(false);
    expect(bad({ deps: "A" })).toBe(false);
    expect(workUnitsSchema.safeParse({ ...good, units: [{ id: "A" }] }).success).toBe(false);
  });
});
