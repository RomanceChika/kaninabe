import { describe, expect, it } from "vitest";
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
  { name: "v3:typecheck", command: "npx", args: ["tsc", "-b"], parser: "tsc" },
  { name: "v3:arch", command: "node", args: ["tools/arch/src/cli.ts", "check"], parser: "lines" },
  { name: "v3:lint", command: "npx", args: ["eslint", "--no-inline-config", "--max-warnings", "0", "-c", "tools/arch/src/eslint.config.mjs", "tools", "compiler", "packages", "conformance"], parser: "tail" },
  { name: "legacy:test", command: "npm", args: ["run", "test:spec-tools"], parser: "tail" },
  { name: "legacy:typecheck", command: "npm", args: ["run", "typecheck:spec-tools"], parser: "tsc" },
  { name: "legacy:lint", command: "npm", args: ["run", "lint:spec-tools"], parser: "tail" },
  { name: "legacy:verify", command: "npm", args: ["run", "verify"], parser: "tail" },
  { name: "install", command: "npm", args: ["ci"], parser: "tail" },
];

interface RootPackage {
  readonly scripts: Readonly<Record<string, string>>;
}

describe("the rows of the table (brief ST-27, 4.2)", () => {
  it("holds exactly the nine rows, in order", () => {
    expect(rows.map((r: { name: string }) => r.name)).toEqual(expected.map((e: Expected) => e.name));
  });

  it.each(expected)("row $name has its command, arguments, parser and side file", (e: Expected) => {
    const row = rows.find((r: { name: string }) => r.name === e.name);
    expect(row?.command).toBe(e.command);
    expect(row?.args).toEqual(e.args);
    expect(row?.parser).toBe(e.parser);
    expect(row?.sideFile).toBe(e.sideFile);
  });

  it("fixes seven options for v3:test and none for the other rows", () => {
    const fixed = (name: string): readonly string[] => rows.find((r: { name: string }) => r.name === name)?.fixed ?? [];
    expect([...fixed("v3:test")].sort()).toEqual(["--config", "--output-file", "--outputFile", "--reporter", "--root", "-c", "-r"]);
    for (const e of expected.filter((x: Expected) => x.name !== "v3:test")) expect(fixed(e.name)).toEqual([]);
  });

  it("takes no extra argument for v3:lint, and hands them on for the other rows", () => {
    expect(rows.filter((r: { extra?: "none" }) => r.extra === "none").map((r: { name: string }) => r.name)).toEqual(["v3:lint"]);
  });
});

describe("the root scripts (brief ST-27, 6 row 8)", () => {
  const scripts = (readRootJson("package.json") as RootPackage).scripts;

  it("names a row of the table with every script whose name starts with `v3:`", () => {
    const names = new Set<string>(rows.map((r: { name: string }) => r.name));
    const v3 = Object.keys(scripts).filter((s: string) => s.startsWith("v3:"));
    expect(v3.length).toBeGreaterThan(0);
    expect(v3.filter((s: string) => !names.has(s))).toEqual([]);
  });

  it("has the four scripts of 4.4, each calling the runner", () => {
    expect(scripts["quiet"]).toBe("node tools/quiet/src/cli.ts");
    for (const name of ["v3:test", "v3:typecheck", "v3:arch"]) expect(scripts[name]).toBe(`node tools/quiet/src/cli.ts ${name}`);
  });
});
