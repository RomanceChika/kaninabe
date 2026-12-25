import { describe, expect, it } from "vitest";
import { pathTableOf } from "../../../shared/src/path-class.ts";
import type { Architecture } from "../../../shared/src/schemas.ts";
import { importFindings } from "../edges.ts";
import type { Context } from "../edges.ts";
import { architecture } from "./fixtures.ts";

const contextOf = (a: Architecture, files: readonly string[] = []): Context => ({ architecture: a, table: pathTableOf(a), files: new Set(files) });
const real = contextOf(architecture);
const checks = (file: string, source: string, ctx: Context = real): string[] => importFindings(file, source, ctx).map((f) => f.check);

describe("importFindings", () => {
  it("names a module that is not in the table as an import not in the table", () => {
    expect(checks("compiler/base/src/a.ts", 'import "@kaninabe/nope";')).toEqual(["import-not-in-table"]);
  });

  it("names a unit that is not in the table as a unit name not in the table, whether or not the importer may import the module", () => {
    expect(checks("compiler/lower/src/a.ts", 'import "@kaninabe/spec/nope";')).toEqual(["unit-name-not-in-table"]);
    expect(checks("compiler/base/src/a.ts", 'import "@kaninabe/spec/nope";')).toEqual(["unit-name-not-in-table"]);
  });

  it("is red on a relative path that leaves every module", () => {
    expect(checks("compiler/base/src/a.ts", 'import "../../../tools/x.ts";')).toEqual(["relative-escape"]);
  });

  it("lets the entry of a module import a module that its row lists", () => {
    expect(checks("compiler/lower/src/index.ts", 'import "@kaninabe/spec"; import "./schema/index.ts";')).toEqual([]);
  });

  it("lets a unit import its own module by name", () => {
    expect(checks("compiler/lower/src/schema/a.ts", 'import "@kaninabe/lower";')).toEqual([]);
  });

  it("ignores a bare package name and a node builtin", () => {
    expect(checks("compiler/base/src/a.ts", 'import "zod"; import "node:fs";')).toEqual([]);
  });

  it("treats a module without unit rules as importing no sibling unit", () => {
    const { lower: _lower, ...rest } = architecture.tree.unitImports;
    const ctx = contextOf({ ...architecture, tree: { ...architecture.tree, unitImports: rest } });
    expect(checks("compiler/lower/src/query/a.ts", 'import "../access/index.ts";', ctx)).toEqual(["unit-import-not-in-table"]);
  });

  it("treats a unit without a row of its own as importing no sibling unit", () => {
    const rules = { ...architecture.tree.unitImports, lower: {} };
    const ctx = contextOf({ ...architecture, tree: { ...architecture.tree, unitImports: rules } });
    expect(checks("compiler/lower/src/query/a.ts", 'import "../access/index.ts";', ctx)).toEqual(["unit-import-not-in-table"]);
  });

  it("is red on an edge that lands in a nested module's directory", () => {
    expect(checks("conformance/src/a.ts", 'import "./../reference/src/index.ts";')).toEqual(["relative-escape"]);
  });

  it("is red on a `require` in tools and still reads its other imports", () => {
    expect(checks("tools/arch/src/a.ts", 'require("x"); import "@kaninabe/base";')).toEqual(["require-used", "tools-import-module"]);
  });
});
