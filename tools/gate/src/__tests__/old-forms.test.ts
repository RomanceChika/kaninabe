import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

const OLD = ["brief-form.ts", "brief-light.ts", "brief-plan.ts", "brief-scope.ts", "brief-text.ts", "brief-run/arguments.ts", "brief-run/print.ts", "brief-run/run.ts", "brief-run/select.ts"];
const ROOT = path.resolve(import.meta.dirname, "../../../..");
const SRC = path.join(ROOT, "tools/gate/src");

it("no program of tools/ reaches the checks of the earlier forms", () => {
  const entries = readdirSync(path.join(ROOT, "tools"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => readdirSync(path.join(ROOT, "tools", entry.name), { recursive: true, encoding: "utf8" }).filter((file) => /^src\/(?:.*\/)?(?:cli|main|[a-z-]*entry)\.ts$/.test(file) && !file.includes("__tests__")).map((file) => path.join(ROOT, "tools", entry.name, file)));
  const reached = new Set(entries);
  for (const file of reached) {
    for (const { fileName } of ts.preProcessFile(readFileSync(file, "utf8"), true, true).importedFiles) {
      if (fileName.startsWith(".") && fileName.endsWith(".ts")) reached.add(path.resolve(path.dirname(file), fileName));
    }
  }
  expect([entries.includes(path.join(SRC, "cli.ts")), reached.has(path.join(SRC, "record.ts"))]).toEqual([true, true]);
  expect(OLD.filter((file) => reached.has(path.join(SRC, file)))).toEqual([]);
});

it("no hook, workflow, npm script or script names them", () => {
  const texts = [".githooks", ".github/workflows", "scripts"].flatMap((folder) => readdirSync(path.join(ROOT, folder), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name)));
  for (const file of [...texts, path.join(ROOT, "package.json")]) expect(readFileSync(file, "utf8"), file).not.toMatch(/\bbrief-(?:run|form|light|plan|text)\b/);
});
