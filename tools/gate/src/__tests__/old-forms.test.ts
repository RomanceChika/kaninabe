import { readFileSync, readdirSync } from "node:fs";
import { isBuiltin } from "node:module";
import path from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../../../..");
const GATE = path.join(ROOT, "tools/gate");
const briefFiles = (folder: string): string[] => readdirSync(path.join(GATE, folder)).filter((name) => name.startsWith("brief-")).sort();

it("the checks of the earlier forms of a brief are gone, with their tests and fixtures; only the runner of gate done-when has a name of theirs", () => {
  expect(briefFiles("src")).toEqual(["brief-run"]);
  expect(readdirSync(path.join(GATE, "src/brief-run"))).toEqual(["runner.ts"]);
  expect(briefFiles("src/__tests__")).toEqual(["brief-form-fixtures"]); // one sample, which ST-245 deletes
  expect(briefFiles("src/collect/__tests__")).toEqual(["brief-scope-status.test.ts"]);
  expect(briefFiles("fixtures")).toEqual(["brief-inside", "brief-outside"]);
});

// CI runs the gate where only the packages of tools/package.json are installed.
it("the command reaches only gate, shared, built-in modules and zod", () => {
  const reached = new Set([path.join(GATE, "src/cli.ts")]);
  const other: string[] = [];
  for (const file of reached) {
    for (const { fileName } of ts.preProcessFile(readFileSync(file, "utf8"), true, true).importedFiles) {
      const target = path.resolve(path.dirname(file), fileName);
      if (fileName.startsWith(".") && /^tools\/(?:gate|shared)\//.test(path.relative(ROOT, target))) reached.add(target);
      else if (!isBuiltin(fileName) && fileName !== "zod") other.push(`${path.relative(ROOT, file)} ${fileName}`);
    }
  }
  expect(reached).toContain(path.join(GATE, "src/judge.ts"));
  expect(other).toEqual([]);
});
