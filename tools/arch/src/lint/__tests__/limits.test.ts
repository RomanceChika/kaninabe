import { ESLint, type Linter } from "eslint";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lintLimits } from "../../../../lint-limits.table.ts";
import type { LimitRow } from "../../../../lint-limits.table.ts";
import { cautions as cautionsConfig, failing as failingConfig } from "../config.ts";
import { failingWithoutGround } from "../ground.ts";
import { blocksOf } from "../rules.ts";

/** The configuration is handed over as a value: by its path the same files would be loaded a second time, outside vitest, and spoil the coverage. */
const run = async (config: Linter.Config[], code: string, filePath = "tools/arch/src/case.ts"): Promise<{ rule: string | null; message: string; severity: number }[]> => {
  const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: config, allowInlineConfig: false });
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((m) => ({ rule: m.ruleId, message: m.message, severity: m.severity }));
};
const failing = (code: string, filePath?: string) => run(failingConfig, code, filePath);
const cautions = (code: string, filePath?: string) => run(cautionsConfig, code, filePath);
const callbacks = (n: number): string => `${"run(() => {\n".repeat(n)}${"});\n".repeat(n)}`;

const branches = (n: number): string => `export const f = (x: number): number => {\n${Array.from({ length: n }, (_, i) => `  if (x === ${i}) return ${i};`).join("\n")}\n  return -1;\n};\n`;
const cases = (n: number): string => `export const f = (x: number): number => {\n  switch (x) {\n${Array.from({ length: n }, (_, i) => `    case ${i}: return ${i};`).join("\n")}\n    default: return -1;\n  }\n};\n`;
const lines = (n: number): string => Array.from({ length: n }, (_, i) => `export const v${i} = ${i};`).join("\n") + "\n";
const body = (n: number): string => `export const f = (): number => {\n${Array.from({ length: n - 3 }, (_, i) => `  const v${i} = ${i};`).join("\n")}\n  return 0;\n};\n`;
const nested = (n: number): string => `export const f = (x: number): number => {\n${"if (x) {\n".repeat(n)}return 1;\n${"}\n".repeat(n)}return 0;\n};\n`;
const params = (n: number): string => `export const f = (${Array.from({ length: n }, (_, i) => `p${i}: number`).join(", ")}): number => ${n};\n`;

describe("the failing configuration", () => {
  it("passes a function of complexity 10 and fails one of 11 with the message of the rule", async () => {
    expect(await failing(branches(9))).toEqual([]);
    const found = await failing(branches(10));
    expect(found).toEqual([{ rule: "complexity", message: "Arrow function has a complexity of 11. Maximum allowed is 10.", severity: 2 }]);
  });
  it("counts a switch once, whatever its cases", async () => {
    expect(await failing(cases(30))).toEqual([]);
  });
  it("fails a parameter typed boolean, with or without a default, and passes a literal union and a field of an options object", async () => {
    const found = await failing("export const f = (on: boolean, off: boolean = false): number => (on || off ? 1 : 0);\n");
    expect(found.map((f) => f.rule)).toEqual(["no-restricted-syntax", "no-restricted-syntax"]);
    expect(found[0]?.message).toContain("a parameter typed boolean");
    expect(await failing('export const f = (mode: "on" | "off", o: { readonly on: boolean }): number => (mode === "on" || o.on ? 1 : 0);\n')).toEqual([]);
  });
  it("keeps failing under an inline disable comment, which is a finding itself", async () => {
    const found = await failing(`/* eslint-disable */\n// eslint-disable-next-line complexity\n${branches(10)}`);
    expect(found.map((f) => f.rule)).toEqual(["arch/no-history-comment", "arch/no-history-comment", "complexity"]);
  });
  it("fails a type assertion, an any type and a non-null assertion, and passes `as const` and `satisfies`", async () => {
    const found = async (code: string, file?: string) => (await failing(code, file)).map((f) => [f.rule, f.message]);
    const assertion = ["@typescript-eslint/consistent-type-assertions", "Do not use any type assertions."];
    const anyType = ["@typescript-eslint/no-explicit-any", "Unexpected any. Specify a different type."];
    const nonNull = ["@typescript-eslint/no-non-null-assertion", "Forbidden non-null assertion."];
    expect(await found("export const a = (x: unknown): string => x as string;\n")).toEqual([assertion]);
    expect(await found("export const a = (x: unknown): string => <string>x;\n")).toEqual([assertion]);
    expect(await found("export const a = (x: unknown): string => x as unknown as string;\n")).toEqual([assertion, assertion]);
    expect(await found("export const a = (x: any): number => 1;\n")).toEqual([anyType]);
    expect(await found("export const a = (...x: any[]): number => 1;\n")).toEqual([anyType]);
    expect(await found("export const a = (x: string | undefined): string => x!;\n")).toEqual([nonNull]);
    expect(await found("export const a = [1] as const;\nexport const b = { c: 1 } satisfies { c: number };\n")).toEqual([]);
  });
  it("fails a type assertion in a test, in a .mts file and in each tree, and under an inline disable comment", async () => {
    const code = "export const a = (x: unknown): string => x as string;\n";
    const assertion = "@typescript-eslint/consistent-type-assertions";
    for (const file of ["tools/arch/src/__tests__/a.ts", "tools/gate/src/a.mts", "compiler/x/src/a.ts", "packages/x/src/a.ts", "conformance/x/a.ts"]) expect((await failing(code, file)).map((f) => f.rule), file).toEqual([assertion]);
    expect((await failing(`/* eslint-disable */\n// eslint-disable-next-line ${assertion}\n${code}`)).map((f) => f.rule)).toEqual(["arch/no-history-comment", "arch/no-history-comment", assertion]);
  });
  it("holds no caution rule", async () => {
    expect(await failing(lines(301) + body(61) + nested(4) + params(4))).toEqual([]);
  });
});

describe("the configuration of the cautions", () => {
  it("lists a file above 300 code lines and not one of 300, blank and comment lines not counted", async () => {
    expect(await cautions(lines(300) + "\n// a comment\n\n")).toEqual([]);
    const found = await cautions(lines(301));
    expect(found).toEqual([{ rule: "max-lines", message: "File has too many lines (301). Maximum allowed is 300.", severity: 1 }]);
  });
  it("lists a function above 60 code lines and not one of 60", async () => {
    expect(await cautions(body(60))).toEqual([]);
    expect(await cautions(body(61))).toEqual([{ rule: "max-lines-per-function", message: "Arrow function has too many lines (61). Maximum allowed is 60.", severity: 1 }]);
  });
  it("lists a depth above 3 and not 3", async () => {
    expect(await cautions(nested(3))).toEqual([]);
    expect(await cautions(nested(4))).toEqual([{ rule: "max-depth", message: "Blocks are nested too deeply (4). Maximum allowed is 3.", severity: 1 }]);
  });
  it("lists more than 3 parameters and not 3", async () => {
    expect(await cautions(params(3))).toEqual([]);
    expect(await cautions(params(4))).toEqual([{ rule: "max-params", message: "Arrow function has too many parameters (4). Maximum allowed is 3.", severity: 1 }]);
  });
  it("lists callbacks nested deeper than 4 in a test and not 4, and none outside the tests", async () => {
    const test = "tools/arch/src/__tests__/case.test.ts";
    expect(await cautions(callbacks(4), test)).toEqual([]);
    expect(await cautions(callbacks(5), test)).toEqual([{ rule: "max-nested-callbacks", message: "Too many nested callbacks (5). Maximum allowed is 4.", severity: 1 }]);
    expect(await cautions(callbacks(5))).toEqual([]);
  });
  it("reads the three kinds of file in each of the four trees", async () => {
    for (const file of ["tools/a.mts", "compiler/a.mjs", "packages/a/src/a.ts", "conformance/a.ts"]) expect((await failing(branches(10), file)).map((f) => f.rule)).toEqual(["complexity"]);
  });
  it("holds no failing rule", async () => {
    expect(await cautions(branches(10) + "export const g = (on: boolean): boolean => on;\n")).toEqual([]);
  });
});

describe("the rows of the limits table", () => {
  it("are the seven failing rows and the five cautions, with their values", () => {
    expect(lintLimits.map((r) => [r.rule, r.value, r.effect])).toEqual([
      ["complexity", 10, "fail"],
      ["boolean-parameter", 0, "fail"],
      ["type-assertion", 0, "fail"],
      ["file-name", 0, "fail"],
      ["file-class", 0, "fail"],
      ["no-history-comment", 0, "fail"],
      ["doc-path-exists", 0, "fail"],
      ["file-code-lines", 300, "caution"],
      ["function-code-lines", 60, "caution"],
      ["depth", 3, "caution"],
      ["parameters", 3, "caution"],
      ["test-callback-depth", 4, "caution"],
    ]);
  });
  it("names a ground on every failing row", () => {
    expect(failingWithoutGround(lintLimits)).toEqual([]);
  });
  it("finds a failing row whose ground is empty or blank, and not a caution without one", () => {
    const rows: LimitRow[] = [
      { rule: "a", value: 1, effect: "fail", ground: "" },
      { rule: "b", value: 1, effect: "fail", ground: "  " },
      { rule: "c", value: 1, effect: "caution", ground: "" },
      { rule: "d", value: 1, effect: "fail", ground: "a source" },
    ];
    expect(failingWithoutGround(rows)).toEqual(["a", "b"]);
  });
  it("gives the rule about test callbacks only to the kinds of file that the configuration reads, below __tests__", async () => {
    const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: cautionsConfig });
    const ruleOf = async (file: string) => (await eslint.calculateConfigForFile(file))?.rules?.["max-nested-callbacks"];
    for (const file of ["a.ts", "a.mts", "a.mjs"]) expect(await ruleOf(`tools/arch/src/__tests__/${file}`)).toBeDefined();
    for (const file of ["a.json", "a.md", "a.txt", "a.tsv"]) expect(await ruleOf(`tools/arch/src/__tests__/${file}`)).toBeUndefined();
    expect(blocksOf(lintLimits, "caution", "warn")[1]?.files).toEqual(["**/__tests__/**/*.[tT][sS]", "**/__tests__/**/*.[mM][tT][sS]", "**/__tests__/**/*.[mM][jJ][sS]"]);
  });
  it("takes the value of the row into the rule", () => {
    expect(blocksOf([{ rule: "complexity", value: 7, effect: "fail", ground: "g" }], "fail", "error")).toEqual([{ files: ["**/*.[tT][sS]", "**/*.[mM][tT][sS]", "**/*.[mM][jJ][sS]"], rules: { complexity: ["error", { max: 7, variant: "modified" }] } }]);
    expect(blocksOf([{ rule: "depth", value: 2, effect: "caution", ground: "" }], "fail", "error").map((b) => b.rules)).toEqual([{}]);
    expect(blocksOf(lintLimits, "fail", "error").map((b) => Object.keys(b.rules))).toEqual([["complexity", "no-restricted-syntax", "@typescript-eslint/consistent-type-assertions", "@typescript-eslint/no-explicit-any", "@typescript-eslint/no-non-null-assertion", "arch/file-name", "arch/file-class", "arch/no-history-comment", "arch/doc-path-exists"]]);
    expect(blocksOf(lintLimits, "caution", "warn").map((b) => Object.keys(b.rules))).toEqual([["max-lines", "max-lines-per-function", "max-depth", "max-params"], ["max-nested-callbacks"]]);
  });
});

describe("the two files that ESLint is given", () => {
  it.each([["../../eslint.config.mjs", "failing"], ["../../eslint.cautions.config.mjs", "cautions"]])("%s hands `%s` on and holds nothing else", (file, name) => {
    const lines = readFileSync(new URL(file, import.meta.url), "utf8").trimEnd().split("\n");
    expect(lines.slice(1)).toEqual([`export { ${name} as default } from "./lint/config.ts";`]);
    expect(lines[0]).toMatch(/^\/\*\* [^*]* \*\/$/);
  });
});
