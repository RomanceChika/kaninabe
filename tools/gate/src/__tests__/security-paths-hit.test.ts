import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readRoot, readRootJson } from "../../../shared/src/__tests__/read-root.ts";
import { architectureSchema } from "../../../shared/src/schemas.ts";
import type { ModuleRow } from "../../../shared/src/schemas.ts";
import { parseRows } from "../ai-tool-config.ts";
import { repos } from "../collect/__tests__/repo.ts";
import { globMatches } from "../glob.ts";
import { SECURITY_PATHS } from "../security-paths.ts";

type Planned = Pick<ModuleRow, "dir" | "root" | "visibility" | "units" | "entries">;

/**
 * The files that the generated `architecture.json` says a module will have: its root, unless the design says that it has none, the index
 * of each of its units and entries, and, when it is public, its `package.json`. A row of the table may wait for one of these and for nothing else.
 */
const plannedFiles = ({ dir, root, visibility, units, entries }: Planned): string[] => [
  ...(root === false ? [] : [`${dir}/src/index.ts`]),
  ...[...units, ...(entries ?? [])].map((name) => `${dir}/src/${name}/index.ts`),
  ...(visibility === "public" ? [`${dir}/package.json`] : []),
];

/** The globs that hit no file of the tree and no planned file: a path was renamed, removed or misspelt, and the row protects nothing. */
const idleGlobs = (globs: Iterable<string>, tracked: readonly string[], modules: readonly Planned[]): string[] => {
  const files = [...tracked, ...modules.flatMap(plannedFiles)];
  return [...globs].filter((glob) => !files.some((file) => globMatches(glob, file)));
};

/** The files that git tracks, by their own names: a new file that nobody has added yet is no reason to keep a row. */
const trackedFiles = (cwd: string): string[] =>
  execFileSync("git", ["ls-files", "-z"], { cwd, encoding: "utf8", maxBuffer: 1 << 28 }).split("\0").filter((name) => name !== "");

const make = repos();

describe("every row of the table of security paths hits a file of the tree, or a path of the design (ST-227)", () => {
  const root = fileURLToPath(new URL("../../../../", import.meta.url));
  const tracked = trackedFiles(root);
  const { modules } = architectureSchema.parse(readRootJson("architecture.json")).tree;
  const globs = [...parseRows(readRoot(SECURITY_PATHS), SECURITY_PATHS).keys()];

  it("holds for the real table, the real tree and the real design", () => {
    expect(idleGlobs(globs, tracked, modules)).toEqual([]);
  });

  it("asks about every row of the table", () => {
    expect(globs.length).toBe(readRoot(SECURITY_PATHS).trimEnd().split("\n").length);
  });

  it.each(globs)("names the row %s when no file and no module of the design is left for it", (glob) => {
    const left = tracked.filter((file) => !globMatches(glob, file));
    const design = modules.filter((row) => !plannedFiles(row).some((file) => globMatches(glob, file)));
    expect(idleGlobs([glob], left, design)).toEqual([glob]);
  });

  const runtime: Planned = { dir: "packages/runtime", visibility: "public", units: ["cache"], entries: ["actor", "actor/wire"] };
  const base: Planned = { dir: "compiler/base", visibility: "library", units: ["artifact"] };
  const expr: Planned = { dir: "compiler/expr", visibility: "library", units: [] };
  const plan: Planned = { dir: "compiler/plan", visibility: "internal", units: [] };
  const contract: Planned = { dir: "packages/contract", root: false, visibility: "public", units: [], entries: ["plan"] };
  const idle = (glob: string, ...files: string[]): boolean => idleGlobs([glob], files, [runtime, base, expr, plan, contract]).length > 0;

  it("waits for these files of a module and for no other", () => {
    expect(plannedFiles(runtime)).toEqual([
      "packages/runtime/src/index.ts", "packages/runtime/src/cache/index.ts", "packages/runtime/src/actor/index.ts",
      "packages/runtime/src/actor/wire/index.ts", "packages/runtime/package.json",
    ]);
    expect(plannedFiles(base)).toEqual(["compiler/base/src/index.ts", "compiler/base/src/artifact/index.ts"]);
    expect(plannedFiles(expr)).toEqual(["compiler/expr/src/index.ts"]);
    expect(plannedFiles(plan)).toEqual(["compiler/plan/src/index.ts"]);
    expect(plannedFiles(contract)).toEqual(["packages/contract/src/plan/index.ts", "packages/contract/package.json"]);
  });

  it.each([
    "packages/runtime/src/**", "packages/runtime/src/actor/**", "packages/runtime/src/actor/wire/**", "packages/runtime/src/cache/**",
    "packages/runtime/package.json", "compiler/base/src/artifact/**", "compiler/expr/src/**",
  ])("lets the row %s wait: the design has the path, and the tree does not have it yet", (glob) => {
    expect(idle(glob)).toBe(false);
  });

  it.each([
    ["a name that the design does not have", "packages/runtime/src/actors/**"],
    ["a file of an entry that is not there yet", "packages/runtime/src/actor/seal.ts"],
    ["another file directly in a module", "packages/runtime/tsconfig.json"],
    ["the package.json of a library", "compiler/base/package.json"],
    ["the package.json of an internal module", "compiler/plan/package.json"],
    ["the root of a module that has none", "packages/contract/src/index.ts"],
    ["a module that the design does not have", "packages/cache/src/**"],
    ["a path outside the modules", "scripts/scan-*"],
  ])("refuses to wait for %s: %s", (_what, glob) => {
    expect(idle(glob)).toBe(true);
  });

  it("is content with a file that is there, whatever the design says, and only with a whole match", () => {
    expect(idle("scripts/scan-*", "scripts/scan-text.sh")).toBe(false);
    expect(idle("scripts/scan-*", "scripts/old/scan-text.sh", "a/scripts/scan-text.sh")).toBe(true);
    expect(idle("scripts/old/**", "scripts/old")).toBe(true);
    expect(idle("scripts/old", "scripts/old/a.sh")).toBe(true);
    expect(idle("scripts/scan-*", "Scripts/scan-text.sh")).toBe(true);
    expect(idle("scripts/old/**", "scripts/old/__tests__/a.test.ts")).toBe(false);
  });

  it("reads the files that git tracks and no other, whatever letters are in their names", () => {
    const repo = make();
    repo.commit({ "a/表 1.sh": "", ".b/c.d": "" });
    writeFileSync(join(repo.dir, "new.sh"), "");
    expect(trackedFiles(repo.dir).sort()).toEqual([".b/c.d", "a/表 1.sh"]);
  });

  it("gives the idle globs in the order of the rows, and nothing for a table with no row", () => {
    expect(idleGlobs(["b/**", "scripts/x", "a/**"], ["scripts/x"], [])).toEqual(["b/**", "a/**"]);
    expect(idleGlobs([], [], [])).toEqual([]);
  });
});
