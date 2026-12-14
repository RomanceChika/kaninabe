import { readdirSync, readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

describe("brief-run dependencies (ST-56, item 9)", () => {
  it("has source files and needs only gate and shared in the gate checkout", () => {
    const src = path.resolve(import.meta.dirname, "..");
    const tools = path.resolve(src, "../..");
    const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((file) =>
      !file.split(path.sep).includes("__tests__") && file.includes("brief-run") && /\.[cm]?[jt]s$/.test(file));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = path.join(src, file);
      const { importedFiles } = ts.preProcessFile(readFileSync(source, "utf8"), true, true);
      for (const { fileName } of importedFiles) {
        if (isBuiltin(fileName)) continue;
        const target = path.resolve(path.dirname(source), fileName);
        expect(fileName.startsWith("."), file + " imports " + fileName).toBe(true);
        expect(path.relative(tools, target), file).toMatch(/^(gate|shared)\//);
      }
    }
  });
});
