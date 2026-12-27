import { builtinModules } from "node:module";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parsePackage, readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { pathTableOf } from "../../../shared/src/path-class.ts";
import { importFindings } from "../edges.ts";
import type { Context } from "../edges.ts";
import { packagesOf } from "../names.ts";
import { architecture, checkAll, greenSnapshot, withFile, withoutFile } from "./fixtures.ts";

const ctx: Context = { architecture, table: pathTableOf(architecture), files: new Set(), packages: new Set(["listed", "@scope/listed"]) };
const checks = (file: string, name: string, form = (text: string): string => `import ${text};`): string[] => importFindings(file, form(JSON.stringify(name)), ctx).map((f) => f.check);

const SOURCE_FILE = "compiler/lower/src/schema/a.ts";
const TEST_FILE = "compiler/lower/src/schema/__tests__/a.test.ts";
const TOOL_FILE = "tools/arch/src/a.ts";
const dirs = architecture.tree.modules.map((m) => m.dir);

const FORMS: readonly (readonly [form: string, source: (text: string) => string])[] = [
  ["an import", (text) => `import { a } from ${text};`],
  ["a type-only import", (text) => `import type { A } from ${text};`],
  ["an export-from", (text) => `export { a } from ${text};`],
  ["a dynamic import", (text) => `const a = async () => import(${text});`],
  ["a type import(...)", (text) => `type A = import(${text}).A;`],
  ["a triple-slash reference to types", (text) => `/// <reference types=${text} />`],
  ["a declare module", (text) => `declare module ${text} {}`],
];

describe("a name that is no relative path, in a file of a module", () => {
  it.each(dirs)("is red on a path from the root into %s, in a source and in a test", (dir) => {
    for (const name of [dir, `${dir}/src/index.ts`, `${dir}/src/index.js`]) {
      expect(checks(SOURCE_FILE, name), name).toEqual(["import-name-unknown"]);
      expect(checks(TEST_FILE, name), name).toEqual(["import-name-unknown"]);
    }
  });

  it.each(FORMS)("is red in %s, and silent there on a listed package", (_form, source) => {
    for (const file of [SOURCE_FILE, TEST_FILE]) {
      expect(checks(file, "compiler/spec/src/index.ts", source)).toEqual(["import-name-unknown"]);
      expect(checks(file, "listed", source)).toEqual([]);
    }
  });

  it.each(["unlisted", "listed2", "Listed", "@scope/other", "@scope", "@other/listed", "tools/arch/src/a.ts", "fs", "node:nope", "node:", "listed/../../compiler/spec/src/index.ts", "listed/./a.ts", "listed/a/..", "@scope/listed/../../../compiler/spec/src/index.ts"])(
    "is red on %s in a source and in a test",
    (name) => {
      expect(checks(SOURCE_FILE, name)).toEqual(["import-name-unknown"]);
      expect(checks(TEST_FILE, name)).toEqual(["import-name-unknown"]);
    },
  );

  it.each(["/compiler/spec/src/index.ts", "file:///compiler/spec/src/index.ts", "data:text/javascript,1", "#spec", ".build/compiler/spec/src/index.d.ts", ".../spec", " ./a.ts", "listed/%2e%2e/a.ts", "listed\\..\\a.ts", ".%2e/a.ts", " listed"])(
    "is red on %j: by its form in a source, and as a name that stands for nothing in a test",
    (name) => {
      expect(checks(SOURCE_FILE, name)).toEqual(["import-name-form"]);
      expect(checks(TEST_FILE, name)).toEqual(["import-name-unknown"]);
    },
  );

  it.each(FORMS)("is red on the empty name in %s: in a source, in a test and in tools/", (_form, source) => {
    expect(checks(SOURCE_FILE, "", source)).toEqual(["import-name-form"]);
    expect(checks(TEST_FILE, "", source)).toEqual(["import-name-unknown"]);
    expect(checks(TOOL_FILE, "", source)).toEqual(["tools-import-module"]);
  });

  it.each(["listed", "listed/a", "listed/a/b.js", "@scope/listed", "@scope/listed/a.js", "node:fs", "node:fs/promises", "node:test"])("control: is silent on %s", (name) => {
    expect(checks(SOURCE_FILE, name)).toEqual([]);
    expect(checks(TEST_FILE, name)).toEqual([]);
  });

  it("is silent on every part of Node written node:<name>, and red on the same name without it", () => {
    const names = builtinModules.filter((name) => !name.startsWith("node:") && !name.startsWith("_"));
    expect(names).toContain("fs");
    for (const name of names) {
      expect(checks(SOURCE_FILE, `node:${name}`), name).toEqual([]);
      expect(checks(SOURCE_FILE, name), name).toEqual(["import-name-unknown"]);
    }
  });

  it("names the refused text, once for each import", () => {
    const messages = importFindings(TEST_FILE, 'import "x/a";\nimport "x/b";', ctx).map((f) => f.message.split(" ")[0]);
    expect(messages).toEqual(['"x/a"', '"x/b"']);
    expect(importFindings(TEST_FILE, 'import "x/a";\nimport "listed/b";', ctx).map((f) => f.check)).toEqual(["import-name-unknown"]);
  });
});

/** Relative paths in another form than names of letters, digits, `_`, `.` and `-` with one `/` between them. */
const OTHER_PATHS = [
  "./%2e%2e/a.ts", "./a%20b.ts", "./a%2fb.ts", "./100%.ts", ".\\a.ts", "..\\a.ts", "./a\\b.ts", "./.\t./a.ts", "./.\n./a.ts", "./.\r./a.ts", "./a?/../b.ts", "./a.ts?raw", "./a.ts?\u2028/b.ts", "./a.ts#a",
  "./a//b.ts", ".//a.ts", "../..//a.ts", "./a//", "./a b.ts", "./é.ts", "./a:b.ts", "./@a.ts", "./a.ts ", "./a.ts\n",
];

describe("a relative path", () => {
  it.each(OTHER_PATHS)("is red on %j, in a test, in a source and in a file of tools/", (name) => {
    expect(checks(TEST_FILE, name)).toEqual(["import-name-unknown"]);
    expect(checks(SOURCE_FILE, name)).toEqual(["import-name-form"]);
    expect(checks(TOOL_FILE, name)).toEqual(["tools-import-module"]);
  });

  it.each([".", ".."])("is red on %j in a test and in a source, and in a file of tools/", (name) => {
    expect(checks(TEST_FILE, name)).toEqual(["import-name-unknown"]);
    expect(checks(SOURCE_FILE, name)).toEqual(["import-name-form"]);
    expect(checks(TOOL_FILE, name)).toEqual(["tools-import-module"]);
  });

  it("is red in a test when it leads to another module, and holds the edge between two units to the table", () => {
    expect(checks(TEST_FILE, "../../../../spec/src/index.ts")).toEqual(["relative-escape"]);
    expect(checks(TEST_FILE, "./a/../../../../../spec/src/index.ts")).toEqual(["relative-escape"]);
    expect(checks(TEST_FILE, "../../query/index.ts")).toEqual(["unit-import-not-in-table"]);
  });

  it("is red in a source by its form alone, and an alias by its form and by what it names", () => {
    expect(checks(SOURCE_FILE, "../../../spec/src/a%20b.ts")).toEqual(["import-name-form"]);
    expect(checks(SOURCE_FILE, "@kaninabe/spec%20")).toEqual(["import-name-form", "import-not-in-table"]);
  });

  it.each(["./a.ts", "../a.ts", "./a-b_c.D2.ts", "./b/a.ts", "./b/../a.ts", "./b/", "./", "../", "./.a"])("control: is silent on %j, which stays in the unit, in a test, a source and a file of tools/", (name) => {
    expect(checks(TEST_FILE, name)).toEqual([]);
    expect(checks(TOOL_FILE, name)).toEqual([]);
    expect(checks(SOURCE_FILE, name)).toEqual([]);
  });
});

describe("a name in a file of tools/", () => {
  it.each(dirs)("is red on every path into %s and into what the build writes of it", (dir) => {
    for (const name of [dir, `${dir}/src/index.ts`, `/${dir}/src/index.ts`, `.build/${dir}/src/index.d.ts`, `../../../${dir}/src/index.ts`, `../../../.build/${dir}/src/index.d.ts`, `./a/../../../../${dir}/src/index.ts`]) {
      expect(checks(TOOL_FILE, name), name).toEqual(["tools-import-module"]);
    }
  });

  it.each(["../../../../elsewhere/compiler/spec/src/index.ts", "listed/../../compiler/spec/src/index.ts", "listed/%2e%2e/a.ts", "/a.ts", "//a.ts", "file:///a.ts", "FILE:///a.ts", " file:///a.ts", "  file:///a.ts", "\u0001file:///a.ts", "f\ti\tle:///a.ts", "git+ssh://a/b.js", "../../../..", "../../../../", "unlisted/a:b.js", "unlisted/a%20b.js", "unlisted\\a.js", "é", "#a", "data:text/javascript,1", "Node:fs"])("is red on %j", (name) => {
    expect(checks(TOOL_FILE, name)).toEqual(["tools-import-module"]);
  });

  it.each(["listed", "unlisted/a.js", "node:fs", "./a.ts", "../../shared/src/schemas.ts", "../../../package.json", "../../../compilers/a.ts", "../../../x/.build/compiler/a.ts", "../../../compiler/.build/spec/a.ts", "@scope/unlisted/a.js", "../../..", "../../../.build/tools/a.d.ts"])("control: is silent on %s", (name) => {
    expect(checks(TOOL_FILE, name)).toEqual([]);
  });
});

describe("a computed name in a file of tools/", () => {
  it("is not judged", () => {
    expect(importFindings(TOOL_FILE, "const a = async () => import(name);", ctx)).toEqual([]);
  });

  it("differs from a refused name, which the finding prints on one line", () => {
    const messages = importFindings(TOOL_FILE, `import ${JSON.stringify("x\ny\u001b")};`, ctx).map((f) => f.message);
    expect(messages).toEqual([expect.stringContaining(String.raw`"x\ny\u001b"`)]);
  });
});

describe("a require", () => {
  it("is named by its text, the empty one too, and a computed one is not", () => {
    const messages = importFindings(TEST_FILE, 'require("a"); require(""); require(name);', ctx).map((f) => f.message);
    expect(messages).toEqual(['require("a"): use import', 'require(""): use import', "require(...): use import"]);
  });
});

describe("the packages that a module may name", () => {
  it("are those of dependencies, devDependencies and optionalDependencies that have a version", () => {
    const text = JSON.stringify({
      dependencies: { a: "1.0.0", b: "^2.1.0", c: "~3.0.0" },
      devDependencies: { d: "4.0.0", e: "file:compiler/spec", f: "link:compiler/spec", g: "npm:other@1.0.0", h: "*", i: "", j: "git+https://example.com/a.git", k: "v1.0.0", l: ">1", m: "1user/repo", n: "1.0.0.tgz", o: "1", p: "1.0.0 || file:a", r: "^^1.0.0", s: "1.0", t: "1x0.0", u: "1.0x0" },
      optionalDependencies: { v: "1.0.0" },
      peerDependencies: { q: "1.0.0" },
    });
    expect([...packagesOf(text)]).toEqual(["a", "b", "c", "d", "v"]);
  });

  it.each([
    { dependencies: { a: "file:compiler/spec" }, devDependencies: { a: "1.0.0" } },
    { dependencies: { a: "1.0.0" }, devDependencies: { a: "file:compiler/spec" } },
    { dependencies: { a: "1.0.0" }, optionalDependencies: { a: "file:compiler/spec" } },
  ])("leave out a package that one list gives no version: %j", (lists) => {
    expect([...packagesOf(JSON.stringify(lists))]).toEqual([]);
  });

  it("are none when the file lists none", () => {
    expect([...packagesOf("{}")]).toEqual([]);
    const files = withFile(withoutFile(greenSnapshot(), "package.json"), "compiler/expr/src/a.ts", 'import "sample";\n');
    expect(checkAll(files).map((f) => f.check)).toContain("import-name-unknown");
  });

  it("are, in this repository, all that its package.json lists", () => {
    const text = readRoot("package.json");
    const { dependencies, devDependencies } = z.object({ dependencies: z.looseObject({}), devDependencies: z.looseObject({}) }).parse(JSON.parse(text));
    expect([...packagesOf(text)].sort()).toEqual(Object.keys({ ...dependencies, ...devDependencies }).sort());
  });

  it("are read by arch check from the root package.json", () => {
    const path = "compiler/expr/src/a.ts";
    const listing = (packages: Record<string, string>): string => JSON.stringify({ ...parsePackage(greenSnapshot()["package.json"] ?? ""), devDependencies: packages });
    const found = (packages: Record<string, string>): string[] => checkAll(withFile(withFile(greenSnapshot(), path, 'import "sample";\n'), "package.json", listing(packages))).map((f) => `${f.check} ${f.path}`);
    expect(found({})).toEqual([`import-name-unknown ${path}`]);
    expect(found({ sample: "1.0.0" })).toEqual([]);
  });
});
