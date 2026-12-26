import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";
import { failing } from "../config.ts";

const run = async (code: string, filePath: string): Promise<{ rule: string | null; severity: number }[]> => {
  const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: failing, allowInlineConfig: false });
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((m) => ({ rule: m.ruleId, severity: m.severity }));
};
const ofArch = async (code: string, filePath: string) => (await run(code, filePath)).filter((m) => m.rule?.startsWith("arch/") !== false);

const anywhere = ["compiler/x/src", "packages/x/src", "conformance/x"];
const emit = ["compiler/emit/src/sql"];
const CASES = [
  { rule: "arch/value-in-sql", code: "export const f = (db: Db, t: string): unknown => db.exec(t);\n", folders: [...anywhere, ...emit] },
  { rule: "arch/made-sql", code: "declare const x: Sql;\n", folders: [...anywhere, ...emit] },
  { rule: "arch/sql-outside", code: "export const x = sql`select 1`;\n", folders: emit },
  { rule: "arch/dynamic-sql", code: "export const x = \"execute v\";\n", folders: emit },
];

describe("the rules about SQL in the failing configuration", () => {
  it.each(CASES)("$rule fails in the trees where it applies, also under an inline disable comment", async ({ rule, code, folders }) => {
    for (const file of folders.flatMap((folder) => [`${folder}/table.ts`, `${folder}/table.mts`])) {
      expect(await ofArch(code, file), file).toEqual([{ rule, severity: 2 }]);
      expect(await ofArch(`/* eslint-disable */\n// eslint-disable-next-line ${rule}\n${code}`, file), file).toEqual([{ rule, severity: 2 }]);
    }
  });

  it("fires none of the four in tools/ or in a __tests__ folder of the trees", async () => {
    const code = CASES.map((c) => c.code.replace("export const x", `export const x${c.rule.length}`)).join("");
    const files = ["tools/x/src/a.ts", "tools/x/src/a.mts", "compiler/x/src/__tests__/a.ts", "packages/x/src/__tests__/a.mts", "conformance/x/__tests__/a.ts", "compiler/emit/src/sql/__tests__/statement.ts"];
    for (const file of files) expect(await ofArch(code, file), file).toEqual([]);
  });

  it("keeps the rules of the limits table on the trees", async () => {
    const branches = `export const f = (x: number): number => {\n${Array.from({ length: 10 }, (_, i) => `  if (x === ${i}) return ${i};`).join("\n")}\n  return -1;\n};\n`;
    for (const file of [...anywhere, ...emit].map((folder) => `${folder}/a.ts`)) expect(await run(branches, file), file).toEqual([{ rule: "complexity", severity: 2 }]);
  });
});
