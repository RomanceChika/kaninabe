import { ESLint } from "eslint";
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { nodeIo } from "../../node-io.ts";
import { failing } from "../config.ts";
import { root } from "../rules.ts";

const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: failing, allowInlineConfig: false });
const run = async (code: string, filePath: string): Promise<{ rule: string | null; severity: number }[]> => {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((m) => ({ rule: m.ruleId, severity: m.severity }));
};

const DATA = "export const a = 1;\n";
const FOLDERS = ["tools/x/src", "tools", "compiler/x/src", "packages/x/src", "conformance/x", "tools/x/src/__tests__", "compiler/x/src/__tests__"];
/** The red case of each rule, and the nearest case that is silent. */
const CASES = [
  { rule: "arch/file-name", red: [DATA, "fooBar.ts"], silent: [DATA, "foo-bar.ts"] },
  { rule: "arch/file-class", red: ["export let a = 1;\n", "rows.table.ts"], silent: ["export let a = 1;\n", "rows.ts"] },
  { rule: "arch/no-history-comment", red: [`// It is no longer read.\n${DATA}`, "a.ts"], silent: [`// It is not read.\n${DATA}`, "a.ts"] },
  { rule: "arch/doc-path-exists", red: [`// See docs/no-such-file.md.\n${DATA}`, "a.ts"], silent: [`// See docs/known-gaps.md.\n${DATA}`, "a.ts"] },
] as const;

describe("the cleanliness rules in the failing configuration", () => {
  it.each(CASES)("$rule fails in every tree and in the tests, also under an inline disable comment", async ({ rule, red: [code, name] }) => {
    for (const folder of FOLDERS) {
      const file = `${folder}/${name}`;
      expect(await run(code, file), file).toEqual([{ rule, severity: 2 }]);
      expect((await run(`/* eslint-disable */\n${code}`, file)).filter((m) => m.rule === rule).length, file).toBeGreaterThan(0);
    }
  });
  it.each(CASES)("$rule control: the nearest case is silent", async ({ silent: [code, name] }) => {
    for (const folder of FOLDERS) expect(await run(code, `${folder}/${name}`), folder).toEqual([]);
  });

  it("arch/file-name sees an extension that is not in lower case, and so do the other failing rules", async () => {
    for (const name of ["foo.TS", "foo.Ts", "foo.MTS", "foo.mJs"]) expect(await run(DATA, `tools/x/src/${name}`), name).toEqual([{ rule: "arch/file-name", severity: 2 }]);
    expect((await run("export const a = (x: any): number => 1;\n", "tools/x/src/foo.TS")).map((m) => m.rule)).toContain("@typescript-eslint/no-explicit-any");
  });
  it("arch/file-name control: the same names in lower case are silent", async () => {
    for (const name of ["foo.ts", "foo.mts", "foo.mjs"]) expect(await run(DATA, `tools/x/src/${name}`), name).toEqual([]);
  });

  it("arch/doc-path-exists takes every tracked file, the list that `arch check` reads", async () => {
    const config = await eslint.calculateConfigForFile("tools/x/src/a.ts");
    expect(config.rules["arch/doc-path-exists"]).toEqual([2, { tree: nodeIo(root).tracked() }]);
    expect(existsSync(path.join(root, "tools/arch/src/lint/rules.ts"))).toBe(true);
    expect(nodeIo(root).tracked()).toContain("tools/arch/src/lint/rules.ts");
  });
});
