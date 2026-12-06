import { describe, expect, it } from "vitest";
import { readImports } from "../imports.ts";

const kinds = (source: string): [string, string][] => readImports(source, "a.ts").map((i) => [i.kind, i.specifier]);

describe("readImports (brief S0-1a, 12.5)", () => {
  it("reads import declarations, with and without bindings", () => {
    expect(kinds(`import { a } from "@kaninabe/base";\nimport "./side.ts";\nimport * as ns from '../x/index.ts';`)).toEqual([
      ["import", "@kaninabe/base"],
      ["import", "./side.ts"],
      ["import", "../x/index.ts"],
    ]);
  });

  it("reads `import type` and `export type … from` as edges", () => {
    expect(kinds(`import type { T } from "@kaninabe/spec";\nexport type { U } from "@kaninabe/expr";`)).toEqual([
      ["type-import", "@kaninabe/spec"],
      ["export-from", "@kaninabe/expr"],
    ]);
  });

  it("reads `export … from` and `export * from`", () => {
    expect(kinds(`export { a } from "./a.ts";\nexport * from "./b.ts";`)).toEqual([
      ["export-from", "./a.ts"],
      ["export-from", "./b.ts"],
    ]);
  });

  it("reads a dynamic import with a string literal and ignores one without", () => {
    expect(kinds(`const m = await import("@kaninabe/plan");\nconst n = await import(name);`)).toEqual([["dynamic", "@kaninabe/plan"]]);
  });

  it("reads `require` with a string literal", () => {
    expect(kinds(`const x = require("@kaninabe/base");`)).toEqual([["require", "@kaninabe/base"]]);
  });

  it("reads `import x = require(...)` as a `require`", () => {
    expect(kinds(`import x = require("@kaninabe/spec");`)).toEqual([["require", "@kaninabe/spec"]]);
  });

  it("reads a `require` whose argument is not a string literal, with an empty specifier", () => {
    expect(kinds(`const x = require(name);\nconst y = require();`)).toEqual([
      ["require", ""],
      ["require", ""],
    ]);
  });

  it("does not read an import that sits in a comment or in a string", () => {
    expect(kinds(`// import "@kaninabe/spec";\n/* import "@kaninabe/plan"; */\nconst s = 'import "@kaninabe/expr"';`)).toEqual([]);
  });

  it("reads nothing from an empty entry", () => {
    expect(kinds("export {};\n")).toEqual([]);
  });
});
