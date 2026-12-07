import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const TOOLS = new URL("../", import.meta.url).pathname;
const SKIPPED = new Set(["node_modules", ".build"]);

/** Every file under a folder, as a path from `tools/` with forward slashes (no folder of dependencies or of build output). */
const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIPPED.has(entry.name)) return [];
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [path.relative(TOOLS, full).split(path.sep).join("/")];
  });

/** The three places the type check of `tools/tsconfig.json` reads: the sources of a tool folder, the table of checks, the tests of the root. */
const covered = (file: string): boolean => file === "checks.table.ts" || file.startsWith("__tests__/") || /^[^/]+\/src\//.test(file);

describe("the type check covers every tool folder (brief ST-29, 4.6)", () => {
  it("reads the three places and no folder by name", () => {
    const config = JSON.parse(readFileSync(path.join(TOOLS, "tsconfig.json"), "utf8")) as { include: string[] };
    expect(config.include).toEqual(["*/src", "checks.table.ts", "__tests__"]);
  });

  it("finds no .ts file of tools/ outside those places", () => {
    const outside = filesUnder(TOOLS).filter((file) => file.endsWith(".ts") && !covered(file));
    expect(outside).toEqual([]);
  });

  it.each([
    ["checks.table.ts", true],
    ["__tests__/a.test.ts", true],
    ["gate/src/main.ts", true],
    ["gate/src/__tests__/a.test.ts", true],
    ["gate/x.ts", false],
    ["gate/fixtures/x.ts", false],
    ["x.ts", false],
  ])("reads %s: %s", (file, expected) => {
    expect(covered(file)).toBe(expected);
  });
});
