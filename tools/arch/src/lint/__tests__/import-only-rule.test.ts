import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";
import { failing } from "../config.ts";

const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: failing, allowInlineConfig: false });
const run = async (code: string, filePath: string): Promise<{ rule: string | null; severity: number }[]> => {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((m) => ({ rule: m.ruleId, severity: m.severity }));
};

const RULE = "arch/import-only";
const CODE = "export const a = process;\n";
const MODULES = ["compiler/x/src", "compiler/emit/src/sql", "packages/x/src", "packages/adapters/x/src", "conformance/src", "conformance/x/src"];
const NAMES = ["a.ts", "a.mts", "a.mjs", "a.table.ts"];

describe("the rule about loading in the failing configuration", () => {
  it("fails in the code of every module, also under an inline disable comment", async () => {
    for (const file of MODULES.flatMap((folder) => NAMES.map((name) => `${folder}/${name}`))) {
      expect((await run(CODE, file)).filter(({ rule }) => rule === RULE), file).toEqual([{ rule: RULE, severity: 2 }]);
      expect((await run(`/* eslint-disable */\n${CODE}`, file)).filter(({ rule }) => rule === RULE), file).toEqual([{ rule: RULE, severity: 2 }]);
    }
  });
  it("fails in every file that is outside `__tests__/`, whatever its name looks like", async () => {
    for (const name of ["a.test.ts", "a.d.ts", "x__tests__/a.ts", "__tests__x/a.ts", "__tests__.ts", "a.TS", "a.MTS", "a.MJS"]) expect((await run(CODE, `compiler/x/src/${name}`)).filter(({ rule }) => rule === RULE), name).toEqual([{ rule: RULE, severity: 2 }]);
  });
  it("fails in an `index.ts`, and in a file that lies directly in a folder of the tree", async () => {
    for (const file of ["compiler/index.ts", "packages/index.ts", "conformance/index.ts", "compiler/a.ts", "packages/a.ts", "conformance/a.ts", "compiler/x/a.ts", "compiler/x/src/index.ts", "packages/x/src/index.ts"]) {
      expect((await run(CODE, file)).filter(({ rule }) => rule === RULE), file).toEqual([{ rule: RULE, severity: 2 }]);
      expect((await run("export const a = Object;\n", file)).filter(({ rule }) => rule === RULE), `control ${file}`).toEqual([]);
    }
  });
  it("control: is silent in the code of a module that names a row, in the tests of a module, and in tools/", async () => {
    for (const folder of MODULES) expect(await run("export const a = Object;\n", `${folder}/a.ts`), folder).toEqual([]);
    for (const folder of [...MODULES.map((module) => `${module}/__tests__`), "tools/x/src"]) expect(await run(CODE, `${folder}/a.ts`), folder).toEqual([]);
  });
});
