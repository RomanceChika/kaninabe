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

  it("reads a dynamic import with a string literal, and one without as an empty specifier", () => {
    expect(kinds(`const m = await import("@kaninabe/plan");\nconst n = await import(name);\nconst o = await import("./a" + ".ts");`)).toEqual([
      ["dynamic", "@kaninabe/plan"],
      ["dynamic", ""],
      ["dynamic", ""],
    ]);
  });

  it("tells a name that is no string literal from a literal without a character", () => {
    const read = (source: string): (readonly [specifier: string, computed: boolean])[] => readImports(source, "a.ts").map((i) => [i.specifier, "computed" in i]);
    expect(read(`import "";\nconst m = await import("");\nconst x = require("");`)).toEqual([["", false], ["", false], ["", false]]);
    expect(read("const m = await import(name);\nconst x = require(name);\nconst y = require();")).toEqual([["", true], ["", true], ["", true]]);
  });

  it("reads the type `import(...)`, alone and inside another type", () => {
    expect(kinds(`type A = import("./a.ts").A;\nconst f = (x: readonly import("./b.ts").B[]): typeof import("./c.ts") => x;`)).toEqual([
      ["type-import", "./a.ts"],
      ["type-import", "./b.ts"],
      ["type-import", "./c.ts"],
    ]);
  });

  it("ignores the type `import(...)` of something that is no string literal", () => {
    expect(kinds("type A = import(B).C;\ntype D = import(1).E;")).toEqual([]);
  });

  it("reads a `declare module` that names a module, and no namespace", () => {
    expect(kinds(`declare module "./a.ts" { interface A { readonly b: 1 } }\nnamespace B { export const c = 1; }\ndeclare global { interface D {} }`)).toEqual([["type-import", "./a.ts"]]);
  });

  it("reads the path and the types of a triple-slash reference, and no reference below the first statement", () => {
    expect(kinds(`/// <reference types="node" />\n/// <reference path="./a.ts" />\n/// <reference path="../a.ts" />\nimport "./b.ts";\n/// <reference path="./c.ts" />`)).toEqual([
      ["type-import", "./a.ts"],
      ["type-import", "../a.ts"],
      ["type-import", "node"],
      ["import", "./b.ts"],
    ]);
  });

  it("reads the path of a triple-slash reference as relative to the file, unless it is absolute", () => {
    expect(kinds(`/// <reference path="a/b.ts" />\n/// <reference path="/a.ts" />`)).toEqual([
      ["type-import", "./a/b.ts"],
      ["type-import", "/a.ts"],
    ]);
  });

  it("leaves the path of a triple-slash reference that starts with a backslash as it is written", () => {
    expect(kinds(String.raw`/// <reference path="\a\b.ts" />`)).toEqual([["type-import", String.raw`\a\b.ts`]]);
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
