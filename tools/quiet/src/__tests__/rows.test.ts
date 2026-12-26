import { matchesGlob } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { readRootJson } from "../../../shared/src/__tests__/read-root.ts";
import { rows } from "../rows.table.ts";
import { V3_TEST_ARGS } from "./support.ts";

interface Expected {
  readonly name: string;
  readonly command: string;
  readonly args: readonly string[];
  readonly parser: string;
  readonly sideFile?: string;
}

const expected: readonly Expected[] = [
  { name: "v3:test", command: "npx", args: V3_TEST_ARGS, parser: "vitest-json", sideFile: ".build/logs/v3-test.json" },
  { name: "v3:db", command: "npx", args: ["vitest", "run", "-c", "vitest.v3.config.mts", "--mode", "db", "--reporter=default", "--reporter=json", "--outputFile.json=.build/logs/v3-db.json"], parser: "vitest-json", sideFile: ".build/logs/v3-db.json" },
  { name: "v3:typecheck", command: "npx", args: ["tsc", "-b"], parser: "tsc" },
  { name: "v3:arch", command: "node", args: ["tools/arch/src/cli.ts", "check"], parser: "lines" },
  { name: "v3:lint", command: "npx", args: ["eslint", "--no-inline-config", "--max-warnings", "0", "-c", "tools/arch/src/eslint.config.mjs", "tools", "compiler", "packages", "conformance"], parser: "tail" },
  { name: "legacy:test", command: "npm", args: ["run", "test:spec-tools"], parser: "tail" },
  { name: "legacy:typecheck", command: "npm", args: ["run", "typecheck:spec-tools"], parser: "tsc" },
  { name: "legacy:lint", command: "npm", args: ["run", "lint:spec-tools"], parser: "tail" },
  { name: "legacy:verify", command: "npm", args: ["run", "verify"], parser: "tail" },
  { name: "install", command: "npm", args: ["ci"], parser: "tail" },
];

describe("the rows of the table (brief ST-27, 4.2)", () => {
  it("holds exactly the ten rows, in order", () => {
    expect(rows.map((r: { name: string }) => r.name)).toEqual(expected.map((e: Expected) => e.name));
  });

  it.each(expected)("row $name has its command, arguments, parser and side file", (e: Expected) => {
    const row = rows.find((r: { name: string }) => r.name === e.name);
    expect(row?.command).toBe(e.command);
    expect(row?.args).toEqual(e.args);
    expect(row?.parser).toBe(e.parser);
    expect(row?.sideFile).toBe(e.sideFile);
  });

  it("fixes seven options for v3:test, those and the mode for v3:db, and none for the other rows", () => {
    const fixed = (name: string): readonly string[] => rows.find((r: { name: string }) => r.name === name)?.fixed ?? [];
    expect([...fixed("v3:test")].sort()).toEqual(["--config", "--output-file", "--outputFile", "--reporter", "--root", "-c", "-r"]);
    expect([...fixed("v3:db")].sort()).toEqual([...fixed("v3:test"), "--mode"].sort());
    for (const e of expected.filter((x: Expected) => !["v3:test", "v3:db"].includes(x.name))) expect(fixed(e.name)).toEqual([]);
  });

  it("takes no extra argument for v3:lint, and hands them on for the other rows", () => {
    expect(rows.filter((r: { extra?: "none" }) => r.extra === "none").map((r: { name: string }) => r.name)).toEqual(["v3:lint"]);
  });
});

describe("the root scripts (brief ST-27, 6 row 8)", () => {
  const scripts = z.object({ scripts: z.record(z.string(), z.string()) }).parse(readRootJson("package.json")).scripts;

  it("names a row of the table with every script whose name starts with `v3:`", () => {
    const names = new Set<string>(rows.map((r: { name: string }) => r.name));
    const v3 = Object.keys(scripts).filter((s: string) => s.startsWith("v3:"));
    expect(v3.length).toBeGreaterThan(0);
    expect(v3.filter((s: string) => !names.has(s))).toEqual([]);
  });

  it("has the scripts of 4.4 and v3:db, each calling the runner", () => {
    expect(scripts["quiet"]).toBe("node tools/quiet/src/cli.ts");
    for (const name of ["v3:test", "v3:db", "v3:typecheck", "v3:arch"]) expect(scripts[name]).toBe(`node tools/quiet/src/cli.ts ${name}`);
  });
});

describe("the configuration that v3:test and v3:db share (ST-195)", () => {
  interface Selection { readonly include: readonly string[]; readonly exclude: readonly string[]; readonly passWithNoTests?: boolean }
  const configuration = async (mode: string): Promise<Selection> => {
    const file: { default: (env: { mode: string }) => { test: Selection } } = await import(new URL("../../../../vitest.v3.config.mts", import.meta.url).href);
    return file.default({ mode }).test;
  };
  const reads = (s: Selection, path: string): boolean => s.include.some((g: string) => matchesGlob(path, g)) && !s.exclude.some((g: string) => matchesGlob(path, g));
  const serverAt = (url: string, major: string): void => {
    vi.stubEnv("V3_DB_URL", url);
    vi.stubEnv("V3_DB_MAJOR", major);
  };
  afterEach(() => { vi.unstubAllEnvs(); });

  it.each(["tools/a/src/__tests__/", "compiler/a/src/__tests__/", "packages/a/src/b/__tests__/", "conformance/src/__tests__/", "packages/a/src/__tests__/x/"])("gives a.db.test.ts of %s to v3:db alone, and adb.test.ts to v3:test alone", async (at: string) => {
    serverAt("postgres://localhost/none", "17");
    const [db, normal] = [await configuration("db"), await configuration("test")];
    expect([reads(db, `${at}a.db.test.ts`), reads(normal, `${at}a.db.test.ts`)]).toEqual([true, false]);
    expect([reads(db, `${at}adb.test.ts`), reads(normal, `${at}adb.test.ts`)]).toEqual([false, true]);
  });

  it("never lets a run without a test pass", async () => {
    serverAt("postgres://localhost/none", "17");
    expect((await configuration("db")).passWithNoTests).toBeUndefined();
    expect((await configuration("test")).passWithNoTests).toBeUndefined();
  });

  it.each(["16", "17"])("reads a server of major version %s", async (major: string) => {
    serverAt("postgres://localhost/none", major);
    await expect(configuration("db")).resolves.toBeDefined();
  });

  it.each(["", "15", "18", "17.2"])("stops v3:db when V3_DB_MAJOR is `%s`, and names the two it takes", async (major: string) => {
    serverAt("postgres://localhost/none", major);
    await expect(configuration("db")).rejects.toThrow(/V3_DB_MAJOR.*17 or 16/);
  });

  it("stops v3:db without V3_DB_URL, and does not ask v3:test for either variable", async () => {
    serverAt("", "17");
    await expect(configuration("db")).rejects.toThrow("V3_DB_URL");
    vi.stubEnv("V3_DB_MAJOR", "");
    await expect(configuration("test")).resolves.toBeDefined();
  });
});
