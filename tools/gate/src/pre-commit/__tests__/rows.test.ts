import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parsePackage, readRoot, readRootJson } from "../../../../shared/src/__tests__/read-root.ts";
import { need } from "../../collect/__tests__/repo.ts";
import { globMatches } from "../../glob.ts";
import { outside } from "../../../../outside.table.ts";
import { NONE, ROWS } from "../rows.ts";
import type { Row } from "../rows.ts";

const FREEZE = z.object({ freeze: z.object({ allow: z.array(z.string()), allowRootFiles: z.array(z.string()) }) });
const IDS = ["frozen", "documents", "tree", "arch", "types", "verify", "workflows", "workflow-table", "script-text", "fence", "framework-types", "framework-lint"];
const globs = (row: Row): readonly string[] => (row.when === "always" ? [] : row.when);
const chosen = (path: string): string[] => ROWS.filter((row) => row.when === "always" || globs(row).some((glob) => globMatches(glob, path))).map((row) => row.id);

describe("the table of the commit hook (ST-40, 4.2)", () => {
  it("holds exactly the twelve rows in their order, each with an argv and a non-empty list of globs (or `always`)", () => {
    expect(ROWS.map((row) => row.id)).toEqual(IDS);
    expect(new Set(ROWS.map((row) => row.id)).size).toBe(ROWS.length);
    for (const row of ROWS) {
      expect(row.argv.length).toBeGreaterThan(0);
      expect(row.when === "always" || row.when.length > 0).toBe(true);
    }
    expect(ROWS.filter((row) => row.when === "always").map((row) => row.id)).toEqual(["frozen", "documents"]);
    expect(ROWS.filter((row) => row.headOnly === true).map((row) => row.id)).toEqual(["arch", "types"]);
  });

  it("the three document tests are one row of four arguments, the patterns left to the runner", () => {
    const row = need(ROWS.find((r) => r.id === "documents"));
    expect(row.argv).toEqual(["node", "--test", "tests/playbook-ledger/*.test.mjs", "tests/slot-ledger/*.test.mjs", "tests/rule-hierarchy/*.test.mjs"]);
  });

  it("every path that the freeze list allows has a check: a glob of a row that is not `always`, or a glob of NONE", () => {
    const { allow: freeze, allowRootFiles: rootFiles } = FREEZE.parse(readRootJson("arch/v3/gate-data.json")).freeze;
    const sample = (glob: string): string => glob.replaceAll("**", "x/y.ts").replaceAll("*", "x");
    const all = ROWS.filter((row) => row.when !== "always").flatMap(globs);
    for (const glob of [...freeze, ...rootFiles]) {
      const path = sample(glob);
      expect([...all, ...NONE].some((g) => globMatches(g, path)), `${glob} (${path})`).toBe(true);
    }
  });

  it.each([
    ["docs/rules/x.md", ["frozen", "documents", "verify"]],
    ["tests/x/y.mjs", ["frozen", "documents", "fence"]],
    ["arch/v3/x.json", ["frozen", "documents", "tree", "arch", "types"]],
    ["package.json", ["frozen", "documents", "arch", "types", "verify", "fence", "framework-types", "framework-lint"]],
    ["package-lock.json", ["frozen", "documents", "arch", "types", "verify", "fence", "framework-types", "framework-lint"]],
    ["legacy/x.ts", ["frozen", "documents"]],
    ["framework/x.ts", ["frozen", "documents"]],
    [".githooks/pre-push", ["frozen", "documents", "arch", "script-text"]],
    ["scripts/push-gate.sh", ["frozen", "documents", "arch", "script-text", "fence"]],
    ["bin/kaninabe.mjs", ["frozen", "documents", "arch"]],
    ["arch/v3/module-tree-check.py", ["frozen", "documents", "tree", "arch", "types"]],
    ["tools/outside.table.ts", ["frozen", "documents", "arch", "types"]],
    ["tools/README.md", ["frozen", "documents", "arch", "types"]],
    [".github/workflows/ci.yml", ["frozen", "documents", "workflows", "workflow-table"]],
    ["scripts/privileged-workflows.tsv", ["frozen", "documents", "arch", "workflow-table", "script-text", "fence"]],
    ["tests/push-gate/no-pipes.test.mjs", ["frozen", "documents", "workflow-table", "script-text", "fence"]],
    ["records/ST-1.json", ["frozen", "documents"]],
    ["AGENTS.md", ["frozen", "documents", "verify"]],
    ["tools/gate/src/a.ts", ["frozen", "documents", "arch", "types"]],
    ["labs/x/y.ts", ["frozen", "documents"]],
    [".claude/skills/add-screen/SKILL.md", ["frozen", "documents", "verify"]],
    [".claude/skills/new-skill/references/a.md", ["frozen", "documents", "verify"]],
  ])("%s selects %j", (path, ids) => {
    expect(chosen(path)).toEqual(ids);
  });

  it("the arch row is selected by every path that a row of `outside` names, and by the places of the four tool kinds and the root package.json (tool-interface.md)", () => {
    const keys = Object.keys(parsePackage(readRoot("package.json")).scripts);
    for (const row of outside.filter((r) => !keys.includes(r.name))) expect(chosen(row.name), row.name).toContain("arch");
    for (const path of ["scripts/x.sh", ".githooks/x", "bin/x.mjs", "tools/x/src/a.ts", "package.json"]) expect(chosen(path), path).toContain("arch");
  });

  it("no glob of a conditional row or of NONE matches .claude/settings.json or the bare skills folder (ST-75)", () => {
    const all = [...ROWS.filter((row) => row.when !== "always").flatMap(globs), ...NONE];
    for (const path of [".claude/settings.json", ".claude/skills", ".claude/skillsx/a.md"]) expect(all.filter((g) => globMatches(g, path)), path).toEqual([]);
  });

  it("the globs of NONE select no row besides the two that always run", () => {
    for (const glob of NONE) expect(chosen(glob.replaceAll("**", "x/y.ts")).filter((id) => id !== "frozen" && id !== "documents"), glob).toEqual([]);
  });
});
