import { describe, expect, it } from "vitest";
import type { RiderRow } from "../../../gate/src/riders.ts";
import type { Architecture } from "../../../shared/src/schemas.ts";
import { riderPathFindings } from "../rider-paths.ts";
import type { WorkUnits } from "../work-units.ts";
import { architecture } from "./fixtures.ts";

type Unit = WorkUnits["units"][number];

const RIDERS = "arch/v3/rider-paths.json";
const BOOK = "arch/v3/interfaces.md";
const OTHER_PLACES = ["root", "docs/rules", "tools/arch", "tools/types-scan", "tools/a/b", "tools/..", "tools/*", "tools/arch + root", "x/tools/arch"];

const unit = (id: string, place: string, host?: string): Unit => ({
  id,
  release: "3.0",
  stage: 0,
  kind: "stopper",
  place,
  code: 0,
  tests: 0,
  carried: 0,
  docs: 0,
  deps: [],
  sizeClass: "normal",
  ...(host === undefined ? {} : { host }),
});

/** The rider row R of the place `tools/arch`, whose host H works in `runtime`. */
const rider = (over: Partial<RiderRow> = {}): RiderRow => ({ row: "R", place: "tools/arch", hostPlace: "runtime", paths: ["tools/arch/**"], ...over });

/** The messages for one rider row; every finding is of the check `rider-paths` and names the table of the rider paths. */
const said = (row: RiderRow, units: readonly Unit[], tree: Architecture = architecture): string[] => {
  const found = riderPathFindings({ rule: "a rule", rows: [row] }, { rule: "a rule", otherPlaces: OTHER_PLACES, units }, tree);
  expect(found.map((f) => [f.check, f.path])).toEqual(found.map(() => ["rider-paths", RIDERS]));
  return found.map((f) => f.message);
};

/** The messages for a row whose place and host place agree with the table of the units: only its paths can be wrong. */
const saidOfPaths = (place: string, paths: string[], tree?: Architecture): string[] =>
  said(rider({ place, paths }), [unit("H", "runtime"), unit("R", place, "H")], tree);

const notOf = (place: string, path: string): string => `R: ${path} is not a path of the place ${place}`;

describe("rider paths: the place and the host place", () => {
  const units = [unit("H", "runtime"), unit("R", "tools/arch", "H")];

  it("says nothing when both are the ones of the table of the units", () => {
    expect(said(rider(), units)).toEqual([]);
  });

  it("names the place that the table of the units does not give the row", () => {
    expect(said(rider(), [unit("H", "runtime"), unit("R", "root", "H")])).toEqual(["R: its place is tools/arch, and the table of the units says root"]);
  });

  it("names the host place that the table of the units does not give the host", () => {
    expect(said(rider({ hostPlace: "tools/arch" }), units)).toEqual(["R: its host place is tools/arch, and the table of the units says runtime"]);
  });

  it("is red on a row that the table of the units does not have", () => {
    expect(said(rider(), [unit("H", "runtime")])).toEqual([
      "R: its place is tools/arch, and the table of the units says no one place",
      "R: its host place is runtime, and the table of the units says no one place",
    ]);
  });

  it.each([
    ["has no host", [unit("H", "runtime"), unit("R", "tools/arch")]],
    ["has a host that the table does not have", [unit("R", "tools/arch", "H")]],
    ["has a host with two rows", [unit("H", "runtime"), unit("H", "runtime"), unit("R", "tools/arch", "H")]],
  ])("is red on the host place when the row %s", (_name, table) => {
    expect(said(rider(), table)).toEqual(["R: its host place is runtime, and the table of the units says no one place"]);
  });

  it("is red on the place when the table of the units has two rows of the id", () => {
    expect(said(rider(), [...units, unit("R", "root", "H")])).toEqual(["R: its place is tools/arch, and the table of the units says no one place"]);
  });

  it("judges the place, the host place and the paths of each of two rows of one id, whichever comes first", () => {
    const rows = [rider({ place: "spec", hostPlace: "root", paths: ["**"] }), rider({ place: "root", hostPlace: "base", paths: ["tools/**"] })];
    const found = riderPathFindings({ rule: "a rule", rows }, { rule: "a rule", otherPlaces: OTHER_PLACES, units }, architecture);
    expect(found.map((f) => f.message)).toEqual([
      "R: its place is spec, and the table of the units says tools/arch",
      "R: its host place is root, and the table of the units says runtime",
      notOf("spec", "**"),
      "R: its place is root, and the table of the units says tools/arch",
      "R: its host place is base, and the table of the units says runtime",
      notOf("root", "tools/**"),
    ]);
  });

  it("takes the place of the host itself when the host has a host too", () => {
    expect(said(rider(), [unit("G", "root"), unit("H", "runtime", "G"), unit("R", "tools/arch", "H")])).toEqual([]);
  });

  it("judges the place, the host place and the paths of every row, and names the id of each", () => {
    const rows = [
      rider({ hostPlace: "root" }),
      rider({ row: "S", place: "root", hostPlace: "root", paths: ["tools/gate/**"] }),
      rider({ row: "T", paths: ["**"] }),
      rider({ row: "U", place: "root" }),
    ];
    const table = { rule: "a rule", otherPlaces: OTHER_PLACES, units: [...units, ...["S", "T", "U"].map((id) => unit(id, "tools/arch", "H"))] };
    expect(riderPathFindings({ rule: "a rule", rows }, table, architecture).map((f) => f.message)).toEqual([
      "R: its host place is root, and the table of the units says runtime",
      "S: its place is root, and the table of the units says tools/arch",
      "S: its host place is root, and the table of the units says runtime",
      "S: tools/gate/** is not a path of the place root",
      "T: ** is not a path of the place tools/arch",
      "U: its place is root, and the table of the units says tools/arch",
      "U: tools/arch/** is not a path of the place root",
    ]);
  });
});

describe("rider paths: the paths of a place", () => {
  it.each([
    ["a module", "runtime", ["packages/runtime/**", BOOK]],
    ["a unit of a module", "spec/domain", ["compiler/spec/**", BOOK]],
    ["a module inside the directory of another", "reference", ["conformance/reference/**", BOOK]],
    ["a tool", "tools/arch", ["tools/arch/**", "tools/plants/arch/**"]],
    ["a tool with a hyphen in its name", "tools/types-scan", ["tools/types-scan/**", "tools/plants/types-scan/**"]],
  ])("says nothing on the paths of %s, together or one alone", (_name, place, paths) => {
    expect(saidOfPaths(place, paths)).toEqual([]);
    for (const path of paths) expect(saidOfPaths(place, [path])).toEqual([]);
  });

  it.each([
    ["tools/arch", "tools/gate/**"],
    ["tools/arch", "tools/plants/gate/**"],
    ["tools/arch", BOOK],
    ["tools/arch", "tools/arch/src/**"],
    ["tools/arch", "tools/arch/src/main.ts"],
    ["tools/arch", "tools/arch"],
    ["tools/arch", "tools/arch/*"],
    ["tools/arch", "tools/arch/** "],
    ["tools/arch", "./tools/arch/**"],
    ["tools/arch", " tools/arch/**"],
    ["tools/arch", "!tools/arch/**"],
    ["tools/arch", "tools/Arch/**"],
    ["tools/arch", "tools/arch/../gate/**"],
    ["tools/arch", "tools/**"],
    ["tools/arch", "**"],
    ["spec/domain", "compiler/spec/src/domain/**"],
    ["spec/domain", "compiler/lower/**"],
    ["spec/domain", "compiler/**"],
    ["spec/domain", "arch/v3/**"],
    ["spec/domain", "arch/v3/module-tree.json"],
    ["runtime", "packages/runtime/src/**"],
    ["runtime", "packages/adapters/**"],
    ["runtime", "packages/**"],
    ["runtime", "arch/v3/**"],
  ])("is red on a row of %s with the path %j", (place, path) => {
    expect(saidOfPaths(place, [path])).toEqual([notOf(place, path)]);
  });

  it("names each wrong path of a row, and not the right one between them", () => {
    expect(saidOfPaths("tools/arch", ["tools/**", "tools/arch/**", "**"])).toEqual([notOf("tools/arch", "tools/**"), notOf("tools/arch", "**")]);
  });

  it.each([
    ["the root", "root", "**"],
    ["a directory outside tools/", "docs/rules", "docs/rules/**"],
    ["a tool that is not in otherPlaces", "tools/nope", "tools/nope/**"],
    ["a directory of a tool", "tools/a/b", "tools/a/b/**"],
    ["the parent directory", "tools/..", "tools/../**"],
    ["a glob", "tools/*", "tools/*/**"],
    ["two places", "tools/arch + root", "tools/arch/**"],
    ["a tool below another directory", "x/tools/arch", "tools/arch/**"],
    ["a unit that its module does not have", "base/nope", "compiler/base/**"],
    ["a unit of another module", "base/domain", "compiler/base/**"],
    ["a module whose directory holds another module", "conformance", "conformance/**"],
  ])("gives no path to %s", (_name, place, path) => {
    expect(saidOfPaths(place, [path, BOOK])).toEqual([notOf(place, path), notOf(place, BOOK)]);
  });

  it("gives a module its paths when the directory of another only begins with the same letters", () => {
    const { tree } = architecture;
    const modules = tree.modules.map((m) => (m.name === "plan" ? { ...m, dir: "compiler/expr-more" } : m));
    expect(saidOfPaths("expr", ["compiler/expr/**"], { ...architecture, tree: { ...tree, modules } })).toEqual([]);
  });

  it.each(["compiler/spec/plan", "compiler/spec/a/plan"])("gives no path to a unit of a module whose directory holds another module at %s", (dir) => {
    const { tree } = architecture;
    const modules = tree.modules.map((m) => (m.name === "plan" ? { ...m, dir } : m));
    expect(saidOfPaths("spec/domain", ["compiler/spec/**"], { ...architecture, tree: { ...tree, modules } })).toEqual([notOf("spec/domain", "compiler/spec/**")]);
  });
});

describe("rider paths: a table that cannot be read", () => {
  const riders = { rule: "a rule", rows: [rider()] };
  const units = { rule: "a rule", otherPlaces: OTHER_PLACES, units: [unit("H", "runtime"), unit("R", "tools/arch", "H")] };

  it.each([
    ["the rider paths with an unknown key", { ...riders, extra: 1 }, units],
    ["a rider row without paths", { ...riders, rows: [{ row: "R", place: "tools/arch", hostPlace: "runtime" }] }, units],
    ["the units with an unknown key", riders, { ...units, extra: 1 }],
    ["the units without otherPlaces", riders, { rule: "a rule", units: units.units }],
  ])("throws on %s", (_name, left, right) => {
    expect(() => riderPathFindings(left, right, architecture)).toThrow();
  });
});
