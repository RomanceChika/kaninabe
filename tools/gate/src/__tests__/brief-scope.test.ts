import { describe, expect, it } from "vitest";
import { briefScope } from "../brief-scope.ts";
import { MARKER, RECORD } from "../collect/__tests__/repo.ts";
import { brief, input } from "./support.ts";

const UNIT = "ST-99";
const BRIEF = `docs/handoffs/${UNIT}.md`;
const SOURCE = "tools/gate/src/a.ts";
const DEEP = "tools/gate/src/collect/a.ts";
const GLOB = "`tools/gate/src/**`";
const HEADER = "| path | change | why named |\n|---|---|---|";
const row = (path: string, change: string): string => `| ${path} | ${change} | ${MARKER} |`;
const scope = (may: string, must = "none", rows: string[] = []): string =>
  ["## 4. Scope", "", `- may change: ${may}`, `- must not change: ${must}`, "- named:", "", HEADER, ...rows, ""].join("\n");

type Status = "A" | "M" | "D" | "T";
const findings = (text: string, diff: Record<string, Status>) => {
  const changes = Object.entries(diff).map(([path, status]) => ({ path, status }));
  const found = briefScope(input({ kind: "stopper", unit: UNIT, paths: Object.keys(diff), briefScope: { text, changes } }));
  for (const { message, path } of found) expect(message.split(path).join("")).not.toContain(MARKER);
  return found;
};

const check = (text: string, diff: Record<string, Status>): string[] => {
  const result = findings(text, diff);
  expect(JSON.stringify(result)).not.toContain(MARKER);
  return brief(result);
};

describe("brief-scope: changed paths (ST-54, item 9)", () => {
  it("requires a name outside may change", () => {
    expect(check(scope(GLOB), { [SOURCE]: "M", "other.ts": "A" })).toEqual(["brief-outside other.ts"]);
  });

  it("must not change excludes an allowed path unless named, including the second glob of a list", () => {
    const may = "`docs/`, " + GLOB;
    const must = "`private/**`, `tools/gate/src/collect/`";
    expect(check(scope(may, must), { [SOURCE]: "A", [DEEP]: "M" })).toEqual([`brief-outside ${DEEP}`]);
    expect(check(scope(may, must, [row(DEEP, "edit")]), { [SOURCE]: "A", [DEEP]: "M" })).toEqual([]);
  });

  it("keeps both matching globs out of the finding message", () => {
    const path = `tools/gate/src/${MARKER}/a.ts`;
    const diff = { [path]: "M" } as const;
    const marked = findings(scope("`tools/gate/src/" + MARKER + "/**`", "`**/" + MARKER + "/*.ts`"), diff);
    expect(brief(marked)).toEqual([`brief-outside ${path}`]);
    expect(marked).toEqual(findings(scope(GLOB, "`**/*.ts`"), diff));
  });

  it.each(["`tools/gate/src/`", GLOB])("%s covers descendants only", (glob) => {
    expect(check(scope(glob), { [DEEP]: "A", "tools/gate/src2/a.ts": "M" })).toEqual(["brief-outside tools/gate/src2/a.ts"]);
  });

  it("a single star stays in its segment", () => {
    expect(check(scope("`tools/gate/src/*`"), { [SOURCE]: "M", [DEEP]: "M" })).toEqual([`brief-outside ${DEEP}`]);
  });

  it("none requires a name even for the brief and the record", () => {
    const diff = { [BRIEF]: "A", [RECORD]: "A", [SOURCE]: "M" } as const;
    const rows = [row(SOURCE, "edit")];
    expect(check(scope("none", "none", rows), diff).sort()).toEqual([`brief-outside ${BRIEF}`, `brief-outside ${RECORD}`]);
    expect(check(scope("none", "none", [...rows, row(BRIEF, "add"), row(RECORD, "add")]), diff)).toEqual([]);
  });

  it("both halves of a rename need permission", () => {
    const diff = { "old.ts": "D", [SOURCE]: "A" } as const;
    expect(check(scope(GLOB), diff)).toEqual(["brief-outside old.ts"]);
    expect(check(scope("none", "none", [row("old.ts", "delete")]), diff)).toEqual([`brief-outside ${SOURCE}`]);
    expect(check(scope(GLOB, "none", [row("old.ts", "delete")]), diff)).toEqual([]);
  });
});

describe("brief-scope: named changes even inside may change (ST-54, item 9)", () => {
  it.each([
    ["add", "A", ["M", "D", "T"]],
    ["edit", "M", ["A", "D"]],
    ["delete", "D", ["A", "M", "T"]],
  ] as const)("%s must occur with the declared status", (change, right, wrong) => {
    const text = scope(GLOB, "none", [row(SOURCE, change)]);
    expect(check(text, { [SOURCE]: right })).toEqual([]);
    expect(check(text, { [DEEP]: "M" })).toEqual([`brief-change ${SOURCE}`]);
    for (const status of wrong) expect(check(text, { [SOURCE]: status }), status).toEqual([`brief-change ${SOURCE}`]);
  });

  it("checks every row even when several named paths are absent", () => {
    const rows = [row(SOURCE, "edit"), row("new.ts", "add"), row("old.ts", "delete")];
    expect(check(scope(GLOB, "none", rows), { [SOURCE]: "M" }).sort()).toEqual(["brief-change new.ts", "brief-change old.ts"]);
  });

  it("a type change counts as edit", () => {
    expect(check(scope("none", "none", [row(SOURCE, "edit")]), { [SOURCE]: "T" })).toEqual([]);
  });
});

describe("brief-scope: unreadable item 4 (ST-54, item 9)", () => {
  const named = row(SOURCE, "add");
  const valid = scope("none", "none", [named]);

  it("keeps the offending line out of the unreadable finding", () => {
    const marked = findings(scope("`" + MARKER + "/**"), {});
    expect(brief(marked)).toEqual([`brief-unreadable ${BRIEF}`]);
    expect(marked).toEqual(findings(scope("`other/**"), {}));
  });

  it.each([
    ["empty brief", ""],
    ["missing heading", valid.replace("## 4. Scope", "## 5. Commits")],
    ["prose", `## 4. Scope\n\nOnly change ${MARKER}.\n`],
    ["prose may", scope(`all of ${MARKER}`)],
    ["prose must", scope("none", MARKER)],
    ["unquoted glob", scope("tools/**")],
    ["missing comma", scope("`src/` `docs/`")],
    ["missing may", valid.replace("- may change: none\n", "")],
    ["missing must", valid.replace("- must not change: none\n", "")],
    ["missing named", valid.replace("- named:\n", "")],
    ["missing table", valid.slice(0, valid.indexOf(HEADER))],
    ["two columns", valid.replace(HEADER, "| path | change |\n|---|---|").replace(named, `| ${SOURCE} | add |`)],
    ["wrong column", valid.replace("why named", "other")],
    ["unknown change", valid.replace("add", MARKER)],
    ["glob path", valid.replace(SOURCE, "tools/*.ts")],
    ["pipe in path", valid.replace(SOURCE, "a|b.ts")],
    ["escaped pipe in path", valid.replace(named, "| a\\|b.ts | add | x |")],
    ["two headings", valid + "\n" + valid],
    ["identical may lines", valid.replace("- named:", "- may change: none\n- named:")],
    ["two may lines", valid.replace("- named:", `- may change: ${GLOB}\n- named:`)],
    ["two must lines", valid.replace("- named:", "- must not change: none\n- named:")],
    ["two named lines", valid.replace("- named:", "- named:\n- named:")],
    ["identical rows", valid + named + "\n"],
    ["conflicting rows", valid + row(SOURCE, "delete") + "\n"],
  ])("%s gives one finding, never per-path findings", (_name, text) => {
    expect(check(text, { [SOURCE]: "A", [BRIEF]: "A", [RECORD]: "A" })).toEqual([`brief-unreadable ${BRIEF}`]);
  });
});

describe("brief-scope: applicability (ST-54, item 9)", () => {
  it("ignores brief data without a unit", () => {
    expect(briefScope(input({ kind: "stopper", paths: [SOURCE], briefScope: { text: MARKER, changes: [{ path: SOURCE, status: "A" }] } }))).toEqual([]);
  });

  it("leaves a missing brief to review-record", () => {
    expect(briefScope(input({ kind: "stopper", unit: UNIT, paths: [SOURCE] }))).toEqual([]);
  });
});
