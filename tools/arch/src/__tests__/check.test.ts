import { describe, expect, it } from "vitest";
import { checkRows } from "../../../checks.table.ts";
import { check } from "../check.ts";
import { greenSnapshot, withFile, withoutFile } from "./fixtures.ts";
import { plants } from "./plants.ts";

describe("arch check on a correct tree", () => {
  it("has no finding", () => {
    expect(check(greenSnapshot())).toEqual([]);
  });

  it("is deterministic: the same snapshot gives the same findings", () => {
    const s = withFile(greenSnapshot(), "compiler/base/src/findings/leak.ts", 'import "@kaninabe/spec";\n');
    expect(check(s)).toEqual(check(s));
  });
});

describe.each(checkRows)("check $id", (row) => {
  const red = plants[row.red];
  const silent = plants[row.silent];

  it(`is red on its plant "${row.red}" and names the offending path`, () => {
    if (red === undefined) throw new Error(`no plant ${row.red}`);
    const findings = check(red.apply(greenSnapshot()));
    const mine = findings.filter((f) => f.check === row.id);
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.map((f) => f.path)).toContain(red.offender);
    expect(mine.every((f) => f.message.length > 0)).toBe(true);
  });

  it(`is silent on its twin "${row.silent}"`, () => {
    if (silent === undefined) throw new Error(`no plant ${row.silent}`);
    expect(check(silent.apply(greenSnapshot()))).toEqual([]);
  });
});

describe("arch check, finding ids", () => {
  it("emits only ids that have a row of the table, on every red plant and on the further cases", () => {
    const ids = new Set<string>(checkRows.map((r) => r.id));
    const extra = [
      withFile(greenSnapshot(), "compiler/expr/src/r.ts", 'const b = require("./other.ts");\n'),
      withFile(greenSnapshot(), "compiler/base/src/__tests__/x.test.ts", 'import "@kaninabe/spec";\n'),
      withoutFile(greenSnapshot(), "packages/package.json"),
    ];
    const all = [...checkRows.map((r) => plants[r.red]?.apply(greenSnapshot()) ?? {}), ...extra].flatMap((snap) => check(snap));
    expect(all.length).toBeGreaterThan(0);
    expect(all.filter((f) => !ids.has(f.check))).toEqual([]);
  });
});

describe("arch check, further cases", () => {
  it("is red on a hand-edited architecture.json (generated-drift)", () => {
    const s = greenSnapshot();
    const text = s["architecture.json"];
    if (text === undefined) throw new Error("fixture has no architecture.json");
    const findings = check(withFile(s, "architecture.json", text.replace('"3.0"', '"3.1"')));
    expect(findings.some((f) => f.check === "generated-drift" && f.path === "architecture.json")).toBe(true);
  });

  it("is red when a generated module tsconfig.json is missing", () => {
    expect(check(withoutFile(greenSnapshot(), "compiler/base/tsconfig.json")).some((f) => f.check === "generated-drift" && f.path === "compiler/base/tsconfig.json")).toBe(true);
  });

  it("is red when a unit of another module is named from a banned unit (`lower/locks` -> `@kaninabe/spec/syntax`)", () => {
    const findings = check(withFile(greenSnapshot(), "compiler/lower/src/locks/uses-syntax.ts", 'import "@kaninabe/spec/syntax";\n'));
    expect(findings.some((f) => f.check === "unit-ban")).toBe(true);
  });

  it("is red when a unit names a sibling unit by module name (`lower/schema` -> `@kaninabe/lower/query`)", () => {
    const findings = check(withFile(greenSnapshot(), "compiler/lower/src/schema/uses-query.ts", 'import "@kaninabe/lower/query";\n'));
    expect(findings.some((f) => f.check === "unit-import-not-in-table")).toBe(true);
  });

  it("is silent when the entry of a module re-exports its own units: the entry is in no unit", () => {
    const s = withFile(greenSnapshot(), "compiler/base/src/index.ts", 'export * from "./findings/index.ts";\nexport * from "./artifact/index.ts";\n');
    expect(check(s)).toEqual([]);
  });

  it("is red (tools-import-module) when a file of tools/ reaches into a module by a relative path", () => {
    const findings = check(withFile(greenSnapshot(), "tools/arch/src/x.ts", 'import "../../../compiler/base/src/index.ts";\n'));
    expect(findings.map((f) => `${f.check} ${f.path}`)).toEqual(["tools-import-module tools/arch/src/x.ts"]);
  });

  it.each([
    ["an `import x = require(...)`", 'import x = require("./other.ts");\n'],
    ["a `require` of a name", "const b = require(name);\n"],
  ])("is red on %s", (_name, source) => {
    const findings = check(withFile(greenSnapshot(), "compiler/expr/src/r.ts", source));
    expect(findings.map((f) => `${f.check} ${f.path}`)).toEqual(["require-used compiler/expr/src/r.ts"]);
  });

  it.each(["x.mjs", "x.cjs", "x.js", "x.jsx", "x.cts"])("reads the imports of %s in a module like those of a .ts file", (name) => {
    const findings = check(withFile(greenSnapshot(), `compiler/base/src/findings/${name}`, 'import "@kaninabe/spec";\n'));
    expect(findings.map((f) => `${f.check} ${f.path}`)).toEqual([`import-not-in-table compiler/base/src/findings/${name}`]);
  });

  it("is red on `require` whatever its argument is", () => {
    const findings = check(withFile(greenSnapshot(), "compiler/expr/src/r.ts", 'const b = require("./other.ts");\n'));
    expect(findings.some((f) => f.check === "require-used")).toBe(true);
  });

  it("reads the tables from arch/v3 and compares architecture.json with them: the two disagreeing is generated-drift", () => {
    const tree = greenSnapshot()["arch/v3/module-tree.json"];
    if (tree === undefined) throw new Error("fixture has no tree");
    const findings = check(withFile(greenSnapshot(), "arch/v3/module-tree.json", tree.replace('"R90, ', '"R90 ')));
    expect(findings.some((f) => f.check === "generated-drift")).toBe(true);
  });

  it("is red when a library unit imports a module that its module may import but its own row does not list (`emit/migrations` -> `@kaninabe/plan`)", () => {
    const findings = check(withFile(greenSnapshot(), "compiler/emit/src/migrations/uses-plan.ts", 'import "@kaninabe/plan";\n'));
    expect(findings.filter((f) => f.check === "library-unit-import").map((f) => f.path)).toEqual(["compiler/emit/src/migrations/uses-plan.ts"]);
    expect(findings.some((f) => f.check === "unit-ban")).toBe(true);
  });

  it("is silent when a library unit imports a module its own row lists (`emit/migrations` -> `@kaninabe/base`)", () => {
    expect(check(withFile(greenSnapshot(), "compiler/emit/src/migrations/uses-base.ts", 'import "@kaninabe/base";\n'))).toEqual([]);
  });

  it("refuses a snapshot without its design files", () => {
    expect(() => check({})).toThrow("the snapshot has no arch/v3/module-tree.json");
  });

  it("is silent on the package.json of a top directory and red on another file next to it (R119)", () => {
    const plain = withFile(greenSnapshot(), "compiler/notes.md", "x\n");
    expect(check(plain).map((f) => `${f.check} ${f.path}`)).toEqual(["dir-outside-table compiler/notes.md"]);
  });

  it("is red when a generated package.json is missing", () => {
    const findings = check(withoutFile(greenSnapshot(), "packages/package.json"));
    expect(findings.some((f) => f.check === "generated-drift" && f.path === "packages/package.json")).toBe(true);
  });

  it("is red (book-table-drift) when the module-table block is missing from the book", () => {
    const text = (greenSnapshot()["arch/v3/interfaces.md"] ?? "").replace(/<!-- \/?generated:module-table[^>]*-->/g, "");
    const findings = check(withFile(greenSnapshot(), "arch/v3/interfaces.md", text));
    expect(findings.some((f) => f.check === "book-table-drift" && f.path === "arch/v3/interfaces.md")).toBe(true);
  });

  it.each([
    ["a type-only import", 'import type { A } from "@kaninabe/spec";'],
    ["a dynamic import", 'void import("@kaninabe/spec");'],
    ["an export-from", 'export { A } from "@kaninabe/spec";'],
  ])("is red on %s of a module the row does not list", (_name, source) => {
    const findings = check(withFile(greenSnapshot(), "compiler/base/src/findings/x.ts", `${source}\n`));
    expect(findings.map((f) => f.check)).toContain("import-not-in-table");
  });

  it("holds a test file of a module to the same table", () => {
    const findings = check(withFile(greenSnapshot(), "compiler/base/src/__tests__/x.test.ts", 'import "@kaninabe/spec";\n'));
    expect(findings.map((f) => f.check)).toContain("import-not-in-table");
  });
});
