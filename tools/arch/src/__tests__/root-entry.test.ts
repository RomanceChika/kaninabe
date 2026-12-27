import { describe, expect, it } from "vitest";
import { z } from "zod";
import { pathTableOf } from "../../../shared/src/path-class.ts";
import { treeSchema } from "../../../shared/src/schemas.ts";
import type { Architecture } from "../../../shared/src/schemas.ts";
import { importFindings } from "../edges.ts";
import type { Finding } from "../finding.ts";
import { sync } from "../sync.ts";
import { architectureWith, python, rawTree, treeRow, without } from "./table-readers.ts";

/** The real table with the field `root` of `contract` replaced (`undefined`: no field). */
const treeWith = (root: unknown): unknown => treeRow("contract", (m) => ({ ...without(m, "root"), ...(root === undefined ? {} : { root }) }));

const BAD: [string, unknown][] = [
  ["true", true],
  ["the string false", "false"],
  ["0", 0],
  ["null", null],
];
const GOOD: [string, unknown][] = [
  ["no field", undefined],
  ["false", false],
];

describe("the field root, in the schema of arch", () => {
  it.each(BAD)("is red on %s", (_label, root) => {
    expect(treeSchema.safeParse(treeWith(root)).success).toBe(false);
  });

  it.each(GOOD)("control: accepts %s", (_label, root) => {
    expect(treeSchema.safeParse(treeWith(root)).success).toBe(true);
  });
});

describe("the field root, in module-tree-check.py", () => {
  it.each(BAD)("is red on %s", (_label, root) => {
    const run = python(treeWith(root));
    expect(run.status).toBe(1);
    expect(run.out).toMatch(/VIOLATION .*root.* contract/);
  });

  it.each(GOOD)("control: is green on %s", (_label, root) => {
    const run = python(treeWith(root));
    expect(run.out).not.toMatch(/VIOLATION/);
    expect([run.status, run.err]).toEqual([0, ""]);
  });
});

describe("the field root of the real table", () => {
  it("is false on contract, and on no other module", () => {
    const got = rawTree().modules.filter((m) => "root" in m).map((m) => [m.name, m["root"]]);
    expect(got).toEqual([["contract", false]]);
  });
});

/** The real table with `contract` given two entries, and `root: false` or no `root`. */
const contractAs = (root: "none" | "rootless"): Architecture =>
  architectureWith(treeRow("contract", (m) => ({ ...without(m, "root"), entries: ["plan", "test-data"], ...(root === "rootless" ? { root: false } : {}) })));

const namesOf = (a: Architecture): { aliases: Record<string, string>; paths: Record<string, string[]> } => {
  const files = sync(a);
  const base = z.looseObject({ compilerOptions: z.looseObject({ paths: z.record(z.string(), z.array(z.string())) }) });
  return {
    aliases: z.record(z.string(), z.string()).parse(JSON.parse(files["vitest.v3.aliases.json"] ?? "")),
    paths: base.parse(JSON.parse(files["tsconfig.base.json"] ?? "")).compilerOptions.paths,
  };
};

describe("arch sync and a module without a root entry", () => {
  const PLAN = "packages/contract/src/plan/index.ts";
  const DATA = "packages/contract/src/test-data/index.ts";

  it("writes no row for the root name, and writes the rows of its entries", () => {
    const { aliases, paths } = namesOf(contractAs("rootless"));
    expect(Object.keys(aliases)).not.toContain("@kaninabe/contract");
    expect(Object.keys(paths)).not.toContain("@kaninabe/contract");
    expect([aliases["@kaninabe/contract/plan"], aliases["@kaninabe/contract/test-data"]]).toEqual([PLAN, DATA]);
    expect([paths["@kaninabe/contract/plan"], paths["@kaninabe/contract/test-data"]]).toEqual([[`./${PLAN}`], [`./${DATA}`]]);
  });

  it("control: changes no other row, the root rows of the other modules among them", () => {
    const rooted = namesOf(contractAs("none"));
    const rootless = namesOf(contractAs("rootless"));
    expect(rooted.aliases["@kaninabe/contract"]).toBe("packages/contract/src/index.ts");
    expect(rootless.aliases).toEqual(without(rooted.aliases, "@kaninabe/contract"));
    expect(rootless.paths).toEqual(without(rooted.paths, "@kaninabe/contract"));
  });
});

const judge = (a: Architecture, file: string, specifier: string): Finding[] =>
  importFindings(file, `import "${specifier}";\n`, { architecture: a, table: pathTableOf(a), files: new Set(["packages/contract/src/index.ts", "packages/contract/src/plan/index.ts"]), packages: new Set() });

describe("an import of the root name of a module without a root entry", () => {
  it.each(["packages/runtime/src/a.ts", "packages/contract/src/plan/a.ts"])("is red in %s, and names the file and the specifier", (file) => {
    const found = judge(contractAs("rootless"), file, "@kaninabe/contract");
    expect(found.map((f) => [f.check, f.path])).toEqual([["module-root-not-in-table", file]]);
    expect(found[0]?.message).toContain("@kaninabe/contract");
  });

  it.each(["packages/runtime/src/a.ts", "packages/contract/src/plan/a.ts"])("control: is silent in %s when the module has its root", (file) => {
    expect(judge(contractAs("none"), file, "@kaninabe/contract")).toEqual([]);
  });

  it("control: an entry of that module is judged as an entry", () => {
    expect(judge(contractAs("rootless"), "packages/runtime/src/a.ts", "@kaninabe/contract/plan")).toEqual([]);
  });

  it("control: the root import of a module that has its root is judged as before", () => {
    const a = contractAs("rootless");
    expect(judge(a, "packages/hosts/next/src/a.ts", "@kaninabe/runtime")).toEqual([]);
    expect(judge(a, "compiler/base/src/a.ts", "@kaninabe/runtime").map((f) => f.check)).toEqual(["import-not-in-table"]);
  });
});

/** The real table with one module given `root: false`, or no `root`. */
const moduleAs = (module: string, root: "none" | "rootless"): Architecture =>
  architectureWith(treeRow(module, (m) => ({ ...without(m, "root"), ...(root === "rootless" ? { root: false } : {}) })));

describe("root: false on a module other than contract", () => {
  const INDEX = "packages/runtime/src/index.ts";
  const importOfRoot = (a: Architecture): Finding[] =>
    importFindings("packages/hosts/next/src/a.ts", 'import "@kaninabe/runtime";\n', { architecture: a, table: pathTableOf(a), files: new Set([INDEX]), packages: new Set() });

  it("writes no row for its root name", () => {
    const { aliases, paths } = namesOf(moduleAs("runtime", "rootless"));
    expect(Object.keys(aliases)).not.toContain("@kaninabe/runtime");
    expect(Object.keys(paths)).not.toContain("@kaninabe/runtime");
  });

  it("control: writes the row when the module has its root", () => {
    const { aliases, paths } = namesOf(moduleAs("runtime", "none"));
    expect([aliases["@kaninabe/runtime"], paths["@kaninabe/runtime"]]).toEqual([INDEX, [`./${INDEX}`]]);
  });

  it("is red on an import of its root name", () => {
    expect(importOfRoot(moduleAs("runtime", "rootless")).map((f) => f.check)).toEqual(["module-root-not-in-table"]);
  });

  it("control: the same import is silent when the module has its root", () => {
    expect(importOfRoot(moduleAs("runtime", "none"))).toEqual([]);
  });
});

describe("root: false on a module with units", () => {
  const unitRows = (a: Architecture): [string[], string[]] => {
    const { aliases, paths } = namesOf(a);
    const names = (rows: object): string[] => Object.keys(rows).filter((n) => n.startsWith("@kaninabe/lower/"));
    return [names(aliases), names(paths)];
  };

  it("still writes the alias row and the paths row of every unit, and no root row", () => {
    const a = moduleAs("lower", "rootless");
    const units = a.tree.modules.find((m) => m.name === "lower")?.units ?? [];
    expect(units).toContain("schema");
    const expected = units.map((u) => `@kaninabe/lower/${u}`);
    expect(unitRows(a)).toEqual([expected, expected]);
    expect(Object.keys(namesOf(a).aliases)).not.toContain("@kaninabe/lower");
  });

  it("control: the unit rows are the same as with its root", () => {
    expect(unitRows(moduleAs("lower", "rootless"))).toEqual(unitRows(moduleAs("lower", "none")));
  });
});
