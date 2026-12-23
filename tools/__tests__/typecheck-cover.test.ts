import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";

const TOOLS = new URL("../", import.meta.url).pathname;
const SKIPPED = new Set(["node_modules", ".build"]);

/** Every file under a folder, as a path from `tools/` with forward slashes (no folder of dependencies or of build output). */
const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIPPED.has(entry.name)) return [];
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [path.relative(TOOLS, full).split(path.sep).join("/")];
  });

/**
 * The places the type check of `tools/tsconfig.json` reads: the sources of a tool folder, the four root tables (of checks, of the tools
 * outside `tools/`, of the process boundaries and of the limits of lint), the tests of the root. A name that starts with a dot is never read by the wildcard of the type check, so it is not covered.
 */
const covered = (file: string): boolean =>
  !file.split("/").some((part) => part.startsWith(".")) && (file === "checks.table.ts" || file === "outside.table.ts" || file === "git-boundaries.table.ts" || file === "lint-limits.table.ts" || file.startsWith("__tests__/") || /^[^/]+\/src\//.test(file));

describe("the type check covers every tool folder (brief ST-29, 4.6)", () => {
  it("reads the six places and no folder by name", () => {
    const config = z.object({ include: z.array(z.string()) }).parse(JSON.parse(readFileSync(path.join(TOOLS, "tsconfig.json"), "utf8")));
    expect(config.include).toEqual(["*/src", "checks.table.ts", "outside.table.ts", "git-boundaries.table.ts", "lint-limits.table.ts", "__tests__"]);
  });

  it("names no exclude and no files list, which would narrow what the include reads", () => {
    const config = z.record(z.string(), z.unknown()).parse(JSON.parse(readFileSync(path.join(TOOLS, "tsconfig.json"), "utf8")));
    expect(Object.keys(config).filter((key) => key === "exclude" || key === "files")).toEqual([]);
  });

  it("finds no .ts file of tools/ outside those places", () => {
    const outside = filesUnder(TOOLS).filter((file) => file.endsWith(".ts") && !covered(file));
    expect(outside).toEqual([]);
  });

  it.each([
    ["checks.table.ts", true],
    ["outside.table.ts", true],
    ["git-boundaries.table.ts", true],
    ["lint-limits.table.ts", true],
    ["__tests__/a.test.ts", true],
    ["gate/src/main.ts", true],
    ["gate/src/__tests__/a.test.ts", true],
    ["gate/x.ts", false],
    ["gate/fixtures/x.ts", false],
    ["x.ts", false],
    ["gate/src/.hid/a.ts", false],
    ["gate/src/.x.ts", false],
    [".hid/src/a.ts", false],
    ["__tests__/.hid/a.ts", false],
  ])("reads %s: %s", (file, expected) => {
    expect(covered(file)).toBe(expected);
  });
});
