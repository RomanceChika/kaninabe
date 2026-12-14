import { readdirSync, readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

describe("brief-run dependencies (ST-56, item 9)", () => {
  it("has source files and needs only gate and shared in the gate checkout", () => {
    const src = path.resolve(import.meta.dirname, "..");
    const tools = path.resolve(src, "../..");
    const sources = new Set<string>();
    for (const file of readdirSync(src, { recursive: true, encoding: "utf8" })) {
      if (file.split(path.sep).includes("__tests__") || !/\.[cm]?[jt]s$/.test(file)) continue;
      const source = path.join(src, file);
      if (file.includes("brief-run") || readFileSync(source, "utf8").includes("brief-run")) sources.add(source);
    }
    expect([...sources].some((source) => source !== path.join(src, "commands.table.ts"))).toBe(true);

    // Set iteration visits newly added dependencies once, even in cycles.
    for (const source of sources) {
      const { importedFiles } = ts.preProcessFile(readFileSync(source, "utf8"), true, true);
      for (const { fileName } of importedFiles) {
        if (!fileName.startsWith(".")) {
          expect(isBuiltin(fileName) || fileName === "zod", source + " imports " + fileName).toBe(true);
          continue;
        }
        const target = path.resolve(path.dirname(source), fileName);
        expect(path.relative(tools, target), source + " imports " + fileName).toMatch(/^(gate|shared)\//);
        sources.add(target);
      }
    }
  });
});
