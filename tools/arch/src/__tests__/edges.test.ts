import { describe, expect, it } from "vitest";
import { pathTableOf } from "../../../shared/src/path-class.ts";
import type { Architecture } from "../../../shared/src/schemas.ts";
import { importFindings } from "../edges.ts";
import type { Context } from "../edges.ts";
import { architecture, checkAll, greenSnapshot, withFile } from "./fixtures.ts";

const contextOf = (a: Architecture, files: readonly string[] = []): Context => ({ architecture: a, table: pathTableOf(a), files: new Set(files), packages: new Set(["zod", "typescript", "@scope/pkg"]) });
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
    ["an import of a default", (path) => `import a from "${path}";`],
    ["an import with attributes", (path) => `import a from "${path}" with { type: "json" };`],
    ["an import of an inline type", (path) => `import { type A } from "${path}";`],
    ["a type-only import", (path) => `import type { A } from "${path}";`],
    ["an export-from", (path) => `export { a } from "${path}";`],
    ["an export-from with attributes", (path) => `export { a } from "${path}" with { type: "json" };`],
    ["an export of everything", (path) => `export * from "${path}";`],
    ["an export of a namespace", (path) => `export * as a from "${path}";`],
    ["a type-only export of everything", (path) => `export type * from "${path}";`],
    ["a type-only export-from", (path) => `export type { A } from "${path}";`],
    ["a dynamic import", (path) => `const a = async () => import("${path}");`],
    ["a dynamic import of a template", (path) => `const a = async () => import(\`${path}\`);`],
    ["a dynamic import with options", (path) => `const a = async () => import("${path}", {});`],
    ["a type import(...)", (path) => `type A = import("${path}").A;`],
    ["a type import(...) with attributes", (path) => `type A = import("${path}", { with: { "resolution-mode": "import" } }).A;`],
    ["a triple-slash reference to a path", (path) => `/// <reference path="${path}" />`],
    ["a triple-slash reference to types", (path) => `/// <reference types="${path}" />`],
    ["a declare module", (path) => `export {}; declare module "${path}" { interface A { readonly b: 1 } }`],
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
    "./__tests__",
  ])("is red on the path %s", (path) => {
    expect(checks(SOURCE_FILE, `import "${path}";`)).toEqual(["test-file-import"]);
  });

  it("is red on a path from the root to a file of the tests, as a file of the tests and as a name that stands for nothing", () => {
    expect(checks(SOURCE_FILE, 'import "compiler/lower/src/schema/__tests__/helper.ts";')).toEqual(["test-file-import", "import-name-unknown"]);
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
    for (const file of ["a.ts", "src/index.ts", "src/a.ts", "src/deep/er/a.ts"]) expect(checks(`${dir}/${file}`, 'import "./__tests__/helper.ts";'), file).toEqual(["test-file-import"]);
    for (const file of ["__tests__/a.ts", "src/__tests__/a.ts", "src/deep/__tests__/er/a.ts"]) expect(checks(`${dir}/${file}`, 'import "./__tests__/helper.ts";'), file).toEqual([]);
  });

  it("reads the escapes of a string literal", () => {
    expect(checks(SOURCE_FILE, 'import "./\\u005f\\u005ftests__/helper.ts";')).toEqual(["test-file-import"]);
  });

  it("is silent on a path in a string or in a comment, which imports nothing", () => {
    expect(checks(SOURCE_FILE, 'export const a = "./__tests__/helper.ts";\n// import "./__tests__/helper.ts";')).toEqual([]);
  });

  it("leaves `import x = require(...)` to the check of `require`, type-only or not", () => {
    expect(checks(SOURCE_FILE, 'import x = require("./__tests__/helper.ts");')).toEqual(["require-used"]);
    expect(checks(SOURCE_FILE, 'import type x = require("./__tests__/helper.ts");')).toEqual(["require-used"]);
  });

  it("does not hold tools/ to it", () => {
    expect(checks("tools/arch/src/a.ts", 'import "./__tests__/helper.ts"; const a = async () => import(name);')).toEqual([]);
  });

  it("reads the module that a type import(...) names like any other import", () => {
    expect(checks("compiler/base/src/a.ts", 'type A = import("@kaninabe/spec").A;')).toEqual(["import-not-in-table"]);
    expect(checks("compiler/lower/src/a.ts", 'type A = import("@kaninabe/spec").A;')).toEqual([]);
  });

  it("reads the module that a `declare module` or a triple-slash reference names like any other import", () => {
    expect(checks("compiler/base/src/a.ts", 'declare module "@kaninabe/spec" { interface A {} }')).toEqual(["import-not-in-table"]);
    expect(checks("compiler/base/src/a.ts", '/// <reference path="../../expr/src/index.ts" />')).toEqual(["relative-escape"]);
    expect(checks("compiler/base/src/a.ts", '/// <reference path="x/../../../expr/src/index.ts" />')).toEqual(["relative-escape"]);
    expect(checks("compiler/base/src/a.ts", '/// <reference path="findings/index.ts" />')).toEqual([]);
  });
});

describe("importFindings, the form of a name", () => {
  const SOURCE_FILE = "compiler/lower/src/schema/a.ts";
  const TEST_FILE = "compiler/lower/src/schema/__tests__/a.test.ts";

  it.each([
    "import(name)",
    'import("./hel" + "per.ts")',
    "import(`./${name}.ts`)",
    'import(("./helper.ts"))',
    'import("./helper.ts" as string)',
    'import(on ? "./a.ts" : "./b.ts")',
    "import()",
  ])("is red on %s, whose name is no string literal, and silent in a test", (call) => {
    expect(checks(SOURCE_FILE, `const a = async () => ${call};`)).toEqual(["import-name-form"]);
    expect(checks(TEST_FILE, `const a = async () => ${call};`)).toEqual([]);
  });

  it.each([
    "./%5F_tests__/helper.ts",
    "./__te\tsts__/helper.ts",
    "./__tests_\n_/helper.ts",
    ".\\__tests__\\helper.ts",
    "./__tests__/helper.ts?x",
    "./__tests__/helper.ts#x",
    "/srv/tree/compiler/lower/src/schema/__tests__/helper.ts",
    "file:///srv/tree/compiler/lower/src/schema/__tests__/helper.ts",
    "data:text/javascript,export{}",
    "#helper",
    " ./helper.ts",
    "./helper.ts\n",
    "./hélper.ts",
    "",
    ".",
    "..",
    "@",
    "node:fs:x",
  ])("is red on the name %j, whatever it leads to", (name) => {
    expect(checks(SOURCE_FILE, `import ${JSON.stringify(name)};`)).toContain("import-name-form");
    expect(checks(SOURCE_FILE, `import ${JSON.stringify(name)};`)).not.toContain("test-file-import");
  });

  it.each(["./helper.ts", "../schema/a-b_c.2.ts", "./data.json", "node:fs", "node:fs/promises", "zod", "typescript", "@scope/pkg", "@scope/pkg/sub.js", "@kaninabe/spec", "@kaninabe/spec/syntax"])("is silent on the name %s", (name) => {
    expect(checks(SOURCE_FILE, `import "${name}";`)).toEqual([]);
  });

  it("is not what is red in a test or in tools/, where the name has checks of their own", () => {
    expect(checks("tools/arch/src/a.ts", 'import "./a%20b.ts";')).toEqual(["tools-import-module"]);
    expect(checks(TEST_FILE, 'import "./a%20b.ts";')).toEqual(["import-name-unknown"]);
  });
});

describe("importFindings, the borders of the two checks of a source", () => {
  const SOURCE_FILE = "compiler/lower/src/schema/a.ts";

  it.each(['import "./__tests__\\\\helper.ts";', 'import type { A } from "./__tests__\\\\helper.ts";'])("is red on a backslash after a plain start: %s", (source) => {
    expect(checks(SOURCE_FILE, source)).toEqual(["import-name-form"]);
  });

  it.each([
    'import type { A } from "./a%20b.ts";',
    'export { a } from "./a%20b.ts";',
    'type A = import("./a%20b.ts").A;',
    'export {}; declare module "./a%20b.ts" {}',
    '/// <reference path="./a%20b.ts" />',
    '/// <reference types="a%20b" />',
    'const a = async () => import("./a%20b.ts");',
  ])("holds the name to its form in every form of import: %s", (source) => {
    expect(checks(SOURCE_FILE, source)).toEqual(["import-name-form"]);
  });

  it.each([
    'type A = import("./a.ts").A<import("./__tests__/helper.ts").B>;',
    'declare module "./a.ts" { type A = import("./__tests__/helper.ts").B; }',
    'const a = async () => import((await import("./__tests__/helper.ts")).name);',
  ])("reads an import inside another one: %s", (source) => {
    expect(checks(SOURCE_FILE, source)).toContain("test-file-import");
  });

  it("decides on the text of the name, and resolves no path", () => {
    expect(checks(SOURCE_FILE, 'import "./__tests__/../helper.ts";')).toEqual(["test-file-import"]);
    expect(checks(SOURCE_FILE, 'import "./__Tests__/helper.ts";')).toEqual([]);
  });

  it("allows letters, digits and `_`, `.`, `-`, `/` in a name, and no other ASCII character", () => {
    const ascii = Array.from({ length: 128 }, (_, code) => String.fromCharCode(code));
    const allowed = ascii.filter((c) => checks(SOURCE_FILE, `import ${JSON.stringify(`./a${c}b`)};`).length === 0);
    expect(allowed.join("")).toBe("-./0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz");
  });

  it("allows a letter, a digit, `.` and `@` as the first character of a name, and no other ASCII character", () => {
    const ascii = Array.from({ length: 128 }, (_, code) => String.fromCharCode(code));
    const hasForm = (name: string): boolean => !checks(SOURCE_FILE, `import ${JSON.stringify(name)};`).includes("import-name-form");
    const allowed = ascii.filter((c) => hasForm(`${c}./a`) || hasForm(`${c}a`));
    expect(allowed.join("")).toBe(".0123456789@ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz");
  });

  it.each([".../a.ts", ".a/b.ts", "_a", "-a", "@/a", "@@a/b", "Node:fs", "http:a"])("is red on the name %s, which starts like no allowed one", (name) => {
    expect(checks(SOURCE_FILE, `import "${name}";`)).toContain("import-name-form");
  });

  it.each(["compiler/lower/src/schema/a.test.ts", "compiler/lower/src/schema/my__tests__/a.ts", "compiler/lower/src/schema/__tests__.ts"])("holds %s, which is outside __tests__/, to both checks", (file) => {
    expect(checks(file, 'import "./__tests__/helper.ts"; const a = async () => import(name);')).toEqual(["test-file-import", "import-name-form"]);
  });

  it.each(['type A = import("@kaninabe/spec").A;', 'declare module "@kaninabe/spec" {}', '/// <reference types="@kaninabe/spec" />', '/// <reference path="../../../compiler/spec/src/index.ts" />'])("is red on a file of tools/ that reaches a module by %s", (source) => {
    expect(checks("tools/arch/src/a.ts", source)).toEqual(["tools-import-module"]);
  });

  it("prints a refused name on one line, and a computed one in words", () => {
    const messages = importFindings(SOURCE_FILE, `import ${JSON.stringify("x\ny\u001b")}; const a = async () => import(name);`, real).map((f) => f.message);
    expect(messages[0]).toContain(String.raw`"x\ny\u001b"`);
    expect(messages[1]).toContain("computed name");
  });

  it.each(["x.ts", "x.mts", "x.cts", "x.tsx", "x.d.ts", "x.js", "x.mjs", "x.cjs", "x.jsx"])("arch check holds the source %s to both checks", (name) => {
    const path = `compiler/lower/src/schema/${name}`;
    const found = checkAll(withFile(greenSnapshot(), path, 'import "./__tests__/helper.ts";\nimport "./a%20b.ts";\n'));
    expect(found.map((f) => `${f.check} ${f.path}`)).toEqual([`import-name-form ${path}`, `test-file-import ${path}`]);
  });
});
