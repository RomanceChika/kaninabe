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

describe("importFindings, the files of the tests", () => {
  const SOURCE_FILE = "compiler/lower/src/schema/a.ts";
  const TEST_FILE = "compiler/lower/src/schema/__tests__/a.test.ts";
  const forms: readonly (readonly [form: string, source: (path: string) => string])[] = [
    ["an import with a binding", (path) => `import { a } from "${path}";`],
    ["an import without a binding", (path) => `import "${path}";`],
    ["an import of a namespace", (path) => `import * as a from "${path}";`],
    ["a type-only import", (path) => `import type { A } from "${path}";`],
    ["an export-from", (path) => `export { a } from "${path}";`],
    ["an export of everything", (path) => `export * from "${path}";`],
    ["a type-only export-from", (path) => `export type { A } from "${path}";`],
    ["a dynamic import", (path) => `const a = async () => import("${path}");`],
    ["a dynamic import of a template", (path) => `const a = async () => import(\`${path}\`);`],
    ["a type import(...)", (path) => `type A = import("${path}").A;`],
    ["a triple-slash reference", (path) => `/// <reference path="${path}" />`],
  ];

  it.each(forms)("is red on %s of a file under __tests__/, and silent on the same import of another file", (_form, source) => {
    expect(checks(SOURCE_FILE, source("./__tests__/helper.ts"))).toEqual(["test-file-import"]);
    expect(checks(SOURCE_FILE, source("./helper.ts"))).toEqual([]);
  });

  it.each(forms)("lets a test make %s of a file under __tests__/", (_form, source) => {
    expect(checks(TEST_FILE, source("./helper.ts"))).toEqual([]);
    expect(checks(TEST_FILE, source("../__tests__/helper.ts"))).toEqual([]);
  });

  it.each([
    "./__tests__/deep/helper.ts",
    "./__tests__/data.json",
    "../schema/__tests__/helper.ts",
    "../../src/__tests__/helper.ts",
    "./sub/__tests__/helper.ts",
    ".\\\\__tests__\\\\helper.ts",
    "/srv/tree/compiler/lower/src/schema/__tests__/helper.ts",
    "file:///srv/tree/compiler/lower/src/schema/__tests__/helper.ts",
    "compiler/lower/src/schema/__tests__/helper.ts",
    "./__tests__/helper.ts?x",
    "./__tests__",
  ])("is red on the path %s", (path) => {
    expect(checks(SOURCE_FILE, `import "${path}";`)).toEqual(["test-file-import"]);
  });

  it.each(["./__tests__.ts", "./my__tests__/helper.ts", "./__tests__x/helper.ts", "./tests/helper.ts", "./__test__/helper.ts", "./helper.test.ts"])("is silent on the path %s, which only looks alike", (path) => {
    expect(checks(SOURCE_FILE, `import "${path}";`)).toEqual([]);
  });

  it("names the test folder of another module beside the edge that the path breaks", () => {
    expect(checks(SOURCE_FILE, 'import "../../../base/src/__tests__/helper.ts";')).toEqual(["test-file-import", "relative-escape"]);
    expect(checks(SOURCE_FILE, 'import "@kaninabe/spec/__tests__/helper.ts";')).toEqual(["test-file-import", "unit-name-not-in-table"]);
  });

  it("names each import once, in the order of the text", () => {
    const source = 'import "./__tests__/b.ts";\nimport "./c.ts";\nimport "./__tests__/a.ts";';
    expect(importFindings(SOURCE_FILE, source, real).map((f) => f.message.split(" ")[0])).toEqual(["./__tests__/b.ts", "./__tests__/a.ts"]);
  });

  it.each(architecture.tree.modules.map((m) => m.dir))("holds every source of %s to it, and none of its tests", (dir) => {
    for (const file of ["src/index.ts", "src/a.ts", "src/deep/er/a.ts"]) expect(checks(`${dir}/${file}`, 'import "./__tests__/helper.ts";'), file).toEqual(["test-file-import"]);
    for (const file of ["src/__tests__/a.ts", "src/deep/__tests__/er/a.ts"]) expect(checks(`${dir}/${file}`, 'import "./__tests__/helper.ts";'), file).toEqual([]);
  });

  it.each(["import(name)", 'import("./__tests" + "__/helper.ts")', "import(`./${name}.ts`)", 'import(("./helper.ts"))', "import()"])("is red on %s in a source, whose name the check cannot read, and silent in a test", (call) => {
    expect(checks(SOURCE_FILE, `const a = async () => ${call};`)).toEqual(["test-file-import"]);
    expect(checks(TEST_FILE, `const a = async () => ${call};`)).toEqual([]);
  });

  it("does not hold tools/ to it", () => {
    expect(checks("tools/arch/src/a.ts", 'import "./__tests__/helper.ts"; const a = async () => import(name);')).toEqual([]);
  });

  it("reads the module that a type import(...) names like any other import", () => {
    expect(checks("compiler/base/src/a.ts", 'type A = import("@kaninabe/spec").A;')).toEqual(["import-not-in-table"]);
    expect(checks("compiler/lower/src/a.ts", 'type A = import("@kaninabe/spec").A;')).toEqual([]);
  });
});
