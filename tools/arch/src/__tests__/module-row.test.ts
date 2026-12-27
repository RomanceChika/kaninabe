import { describe, expect, it } from "vitest";
import { treeSchema } from "../../../shared/src/schemas.ts";
import { python, rawTree, treeRow, without } from "./table-readers.ts";

type Row = Record<string, unknown>;
type Division = "contract" | "compiler" | "runtime" | "conformance";

const real = treeSchema.parse(rawTree());
const namesIn = (...divisions: Division[]): string[] => real.modules.filter((m) => divisions.includes(m.division)).map((m) => m.name);

/** The real table with modules added to the allowed imports of one module. */
const importing = (module: string, ...added: string[]): ReturnType<typeof rawTree> =>
  treeRow(module, (m) => ({ ...m, imports: [...(real.modules.find((r) => r.name === module)?.imports ?? []), ...added] }));

type NamedRow = Row & { name: string };
const rowOf = (module: string): NamedRow => rawTree().modules.find((m) => m.name === module) ?? { name: "" };
/** The real table with rows added at its end. */
const withRows = (...rows: NamedRow[]): unknown => ({ ...rawTree(), modules: [...rawTree().modules, ...rows] });

/** What `module-tree-check.py` prints about a table, one text per violation. */
const violations = (tree: unknown): string[] =>
  python(tree).out.split("\n").filter((line) => line.startsWith("VIOLATION ")).map((line) => line.slice("VIOLATION ".length));

describe("the allowed imports of a shipped module, in module-tree-check.py", () => {
  it("is red when runtime may import a compiler module, and that is the only violation", () => {
    expect(python(importing("runtime", "plan")).status).toBe(1);
    expect(violations(importing("runtime", "plan"))).toEqual(["shipped imports compiler runtime plan"]);
  });

  it.each(namesIn("runtime"))("is red on every module of the compiler and of conformance, in the row of %s", (module) => {
    const others = namesIn("compiler", "conformance");
    expect(others).toContain("plan");
    const said = violations(importing(module, ...others)).filter((v) => v.startsWith("shipped imports compiler "));
    expect(said).toEqual(others.map((other) => `shipped imports compiler ${module} ${other}`));
  });

  it("control: is green when a shipped module may import one more shipped module", () => {
    const run = python(importing("testkit", "adapter-log-axiom"));
    expect([run.status, run.err]).toEqual([0, ""]);
    expect(violations(importing("testkit", "plan"))).toEqual(["shipped imports compiler testkit plan"]);
  });
});

describe("the allowed imports of a compiler module, in module-tree-check.py", () => {
  it.each(namesIn("compiler"))("is red on every shipped module and on every module of conformance, in the row of %s", (module) => {
    const shipped = namesIn("runtime", "conformance");
    expect(shipped).toContain("runtime");
    const said = violations(importing(module, ...shipped)).filter((v) => v.startsWith("compiler imports shipped "));
    expect(said).toEqual(shipped.map((other) => `compiler imports shipped ${module} ${other}`));
  });

  it("control: is green when a compiler module may import one more compiler module", () => {
    const run = python(importing("evidence", "expr"));
    expect([run.status, run.err]).toEqual([0, ""]);
  });
});

describe("the modules that few may import, in module-tree-check.py", () => {
  const importers = (imported: string, message: string): string[] =>
    real.modules.map((m) => m.name).filter((name) => name !== imported && violations(importing(name, imported)).includes(message.replace("%s", name)));

  it("is red on an import of conformance in the row of every other module", () => {
    expect(importers("conformance", "conformance imported by %s")).toEqual(real.modules.map((m) => m.name).filter((name) => name !== "conformance"));
  });

  it("is red on an import of reference in the row of every other module but conformance", () => {
    expect(importers("reference", "reference imported by %s")).toEqual(real.modules.map((m) => m.name).filter((name) => name !== "reference" && name !== "conformance"));
    expect(rowOf("conformance")["imports"]).toContain("reference");
  });
});

describe("the allowed imports of contract, in module-tree-check.py", () => {
  it("is red on every other module", () => {
    const others = real.modules.map((m) => m.name).filter((name) => name !== "contract");
    const said = violations(importing("contract", ...others)).filter((v) => v.startsWith("contract imports a module "));
    expect(said).toEqual(others.map((other) => `contract imports a module contract ${other}`));
  });

  it("is red on a module that imports nothing itself, and that is the only violation", () => {
    expect(violations(importing("contract", "base"))).toEqual(["contract imports a module contract base"]);
  });

  it("is red on an import in any row of the division contract, whatever its name", () => {
    const second = { ...rowOf("lint-config"), name: "sample", division: "contract", imports: ["plan"] };
    expect(violations(withRows(second))).toContain("contract imports a module sample plan");
  });

  it("control: is green on the row with no import", () => {
    const run = python(importing("contract"));
    expect([run.status, run.err]).toEqual([0, ""]);
  });
});

describe("the rows of a table, in module-tree-check.py", () => {
  it.each(real.modules.map((m) => m.name))("is red on two rows and on three rows of %s", (module) => {
    const row = rowOf(module);
    const expected = [`module with more than one row ${module}`, `directory with more than one row ${String(row["dir"])}`];
    expect(violations(withRows(row))).toEqual(expected);
    expect(violations(withRows(row, row))).toEqual(expected);
  });

  it("is red on a second row of runtime that may import more, before and after the first", () => {
    const wide = { ...rowOf("runtime"), imports: ["contract", "plan"] };
    const tree = rawTree();
    expect(violations(withRows(wide))).toContain("module with more than one row runtime");
    expect(violations({ ...tree, modules: [wide, ...tree.modules] })).toContain("module with more than one row runtime");
  });

  it("is red on a second name for one directory", () => {
    expect(violations(withRows({ ...rowOf("lint-config"), name: "lint-config2" }))).toEqual(["directory with more than one row packages/lint-config"]);
  });

  it("control: is green on one more module in a directory of its own", () => {
    const run = python(withRows({ ...rowOf("lint-config"), name: "lint-config2", dir: "packages/lint-config2" }));
    expect([run.status, run.err]).toEqual([0, ""]);
  });

  it("control: is green on the rows in another order, and as red as before on a wrong import in it", () => {
    const reversed = (tree: ReturnType<typeof rawTree>): unknown => ({ ...tree, modules: tree.modules.toReversed() });
    const run = python(reversed(rawTree()));
    expect([run.status, run.err]).toEqual([0, ""]);
    expect(violations(reversed(importing("runtime", "plan")))).toEqual(["shipped imports compiler runtime plan"]);
  });
});

const DIVISIONS = ["contract", "compiler", "runtime", "conformance"] as const;
/** A directory, and the divisions that a module in it may have. */
const PLACES: [string, readonly Division[]][] = [
  ["packages/contract", ["contract", "runtime"]],
  ["packages/contract/sample", ["runtime"]],
  ["packages/contracts", ["runtime"]],
  ["packages/sample", ["runtime"]],
  ["packages/adapters/sample", ["runtime"]],
  ["compiler/sample", ["compiler"]],
  ["conformance", ["conformance"]],
  ["conformance/sample", ["conformance"]],
  ["packages", []],
  ["compiler", []],
  ["compilers/sample", []],
  ["packages/../compiler/sample", []],
  ["compiler/../packages/sample", []],
  ["conformance/../packages/sample", []],
  ["packages/sample/", []],
  ["compiler/sample/", []],
  ["packages/Sample", []],
  ["packages/sample\n", []],
  ["tools/sample", []],
];

describe("the division of a module and its directory, in module-tree-check.py", () => {
  it.each(PLACES)("takes for %j only the divisions of that place", (dir, allowed) => {
    const red = DIVISIONS.filter((division) => {
      const said = violations(withRows({ ...rowOf("lint-config"), name: "sample", division, dir, imports: [] }));
      return said.includes(`division of another directory sample ${division} ${dir.trimEnd()}`);
    });
    expect(red).toEqual(DIVISIONS.filter((division) => !allowed.includes(division)));
  });

  it("is red when a shipped module calls itself a compiler module, whatever it may import", () => {
    const tree = treeRow("lint-config", (m) => ({ ...m, division: "compiler", imports: ["contract", "plan"] }));
    expect(violations(tree)).toEqual(["division of another directory lint-config compiler packages/lint-config"]);
  });

  it("is red when another shipped module calls itself contract", () => {
    const tree = treeRow("lint-config", (m) => ({ ...m, division: "contract", imports: [] }));
    expect(violations(tree)).toEqual(["division of another directory lint-config contract packages/lint-config"]);
  });
});

describe("the name of a module, in both readers", () => {
  const named = (name: string): unknown => withRows({ ...rowOf("lint-config"), name, dir: "packages/sample" });

  it.each(["contract/plan", "Sample", "sample ", "-sample", "sample-", "sample\n", "", "a.b"])("is red on %j", (name) => {
    expect(violations(named(name)).map((v) => v.trimEnd())).toEqual([`form of module name ${name}`.trimEnd()]);
    expect(treeSchema.safeParse(named(name)).error?.issues.map((i) => i.path.at(-1))).toEqual(["name"]);
  });

  it.each(["s", "sample", "sample-2"])("control: is green on %j", (name) => {
    const run = python(named(name));
    expect([run.status, run.err]).toEqual([0, ""]);
    expect(treeSchema.safeParse(named(name)).success).toBe(true);
  });
});

describe("the name of a unit, in both readers", () => {
  const withUnit = (unit: string): unknown => {
    const tree = treeRow("lint-config", (m) => ({ ...m, units: [unit] }));
    return { ...tree, unitImports: { ...tree.unitImports, "lint-config": { [unit]: [] } } };
  };

  it.each(["a/b", "..", "../sample", "Sample", "sample ", "-sample", "sample-", "sample\n", "", "a.b"])("is red on %j", (unit) => {
    expect(violations(withUnit(unit)).map((v) => v.trimEnd())).toEqual([`form of unit name lint-config ${unit}`.trimEnd()]);
    expect(treeSchema.safeParse(withUnit(unit)).error?.issues.map((i) => i.path.slice(-2)) ?? []).toContainEqual(["units", 0]);
  });

  it.each(["s", "sample", "sample-2"])("control: is green on %j", (unit) => {
    const run = python(withUnit(unit));
    expect([run.status, run.err]).toEqual([0, ""]);
    expect(treeSchema.safeParse(withUnit(unit)).success).toBe(true);
  });
});

describe("the group of a module in the directory of a group, in module-tree-check.py", () => {
  const inside = (dir: string, more: Row = {}): NamedRow => ({ ...rowOf("lint-config"), name: "sample", dir, imports: [], pattern: "Port and adapter.", ...more });

  it.each(["packages/adapters", "packages/adapters/sample", "packages/adapters/sample/deep", "packages/hosts", "packages/hosts/sample"])("is red on a row without a group in %s, and that is the only violation", (dir) => {
    expect(violations(withRows(inside(dir)))).toEqual(["group row sample"]);
  });

  it("is red on a row of the other group", () => {
    expect(violations(withRows(inside("packages/adapters/sample", { name: "host-sample", group: "host", side: "driving" })))).toEqual(["group row host-sample", "group row host-sample"]);
  });

  it.each([
    ["packages/adapters/sample", { name: "adapter-sample", group: "adapter", side: "driven" }],
    ["packages/hosts/sample", { name: "host-sample", group: "host", side: "driving" }],
    ["packages/adapters-sample", {}],
  ])("control: is green on %s with the row of that place", (dir, more) => {
    const run = python(withRows(inside(dir, more)));
    expect([run.status, run.err]).toEqual([0, ""]);
  });
});

describe("a name with no row and a value outside the table", () => {
  it.each(["plan ", "Plan", "nope"])("is red in module-tree-check.py on the import of %j", (name) => {
    expect(violations(importing("lint-config", name))).toEqual([`unknown import lint-config ${name}`]);
  });

  it("is red in module-tree-check.py on another value of division", () => {
    const tree = treeRow("lint-config", (m) => ({ ...m, division: "Runtime" }));
    expect(violations(tree)).toContain("division of another directory lint-config Runtime packages/lint-config");
  });

  it.each(["Runtime", "", null])("is red in module-tree-check.py on the division %j with an empty directory", (division) => {
    const tree = treeRow("lint-config", (m) => ({ ...m, division, dir: "" }));
    expect(violations(tree).map((v) => v.split(" lint-config")[0])).toContain("division of another directory");
  });

  it.each(["division", "tier"])("is red in the schema on another value of %s", (key) => {
    const read = treeSchema.safeParse(treeRow("lint-config", (m) => ({ ...m, [key]: "Runtime" })));
    expect(read.error?.issues.map((i) => i.path.at(-1))).toEqual([key]);
  });
});

/** The field that holds the reason of a row, a module that must have it, and what the check says without it. */
const REASONS = [
  { key: "why_independent", module: "runtime", tier: "feature", message: "feature without why_independent" },
  { key: "pattern", module: "expr", tier: "shared", message: "shared part without pattern" },
] as const;
const EMPTY: [string, unknown][] = [
  ["an empty text", ""],
  ["a space", " "],
  ["a tab and a newline", "\t\n"],
  ["a full-width space", "\u3000"],
  ["a space of no width", "\u200b"],
  ["punctuation", "-"],
  ["digits", "42"],
  ["a number", 42],
  ["null", null],
  ["a list that holds a word", ["Usable"]],
];
const REASON_TEXTS: [string, string][] = [
  ["a sentence", "Usable alone."],
  ["one letter", "x"],
  ["a text in another script", "単独で使える"],
];

describe.each(REASONS)("the field $key", ({ key, module, tier, message }) => {
  const rowWith = (value: unknown): unknown => treeRow(module, (m) => ({ ...m, [key]: value }));

  it("is red in module-tree-check.py when the field is missing", () => {
    expect(violations(treeRow(module, (m) => without(m, key)))).toEqual([`${message} ${module}`]);
  });

  it(`is asked of every ${tier} module, and of no other`, () => {
    const tree = rawTree();
    const bare = { ...tree, modules: tree.modules.map((m) => ({ ...without(m, key), name: m.name })) };
    const expected = real.modules.filter((m) => m.tier === tier).map((m) => `${message} ${m.name}`);
    expect(expected).toContain(`${message} ${module}`);
    expect(violations(bare).filter((v) => v.startsWith(message))).toEqual(expected);
  });

  it.each(EMPTY)("is red in both readers on %s", (_label, value) => {
    expect(violations(rowWith(value))).toEqual([`${message} ${module}`]);
    const read = treeSchema.safeParse(rowWith(value));
    expect(read.error?.issues.map((i) => i.path.at(-1))).toEqual([key]);
  });

  it.each(REASON_TEXTS)("control: is green in both readers on %s", (_label, value) => {
    const run = python(rowWith(value));
    expect([run.status, run.err]).toEqual([0, ""]);
    expect(treeSchema.safeParse(rowWith(value)).success).toBe(true);
  });
});

describe("the field pattern of an adapter or a host, in module-tree-check.py", () => {
  it.each(real.modules.filter((m) => m.group !== undefined).map((m) => m.name))("is red in the group row of %s when it says nothing", (module) => {
    expect(violations(treeRow(module, (m) => ({ ...m, pattern: " " })))).toEqual([`shared part without pattern ${module}`, `group row ${module}`]);
  });

  it("control: is green when it says something", () => {
    const run = python(treeRow("host-next", (m) => ({ ...m, pattern: "Port and adapter." })));
    expect([run.status, run.err]).toEqual([0, ""]);
  });
});

const KEYS = ["name", "division", "group", "side", "tier", "dir", "visibility", "imports", "units", "entries", "root", "pattern", "why_independent"];

describe("the names of the fields of a row, in the schema of arch", () => {
  const holderOf = (key: string): string => rawTree().modules.find((m) => key in m)?.name ?? "";

  it("are these, in the real table", () => {
    expect([...new Set(rawTree().modules.flatMap((m) => Object.keys(m)))].sort()).toEqual([...KEYS].sort());
  });

  it.each(KEYS)("is red when %s is misspelt, and names the misspelt field", (key) => {
    const misspelt = `${key}x`;
    const renamed = (m: Row): Row => ({ ...without(m, key), [misspelt]: m[key] });
    const issues = treeSchema.safeParse(treeRow(holderOf(key), renamed)).error?.issues ?? [];
    expect(issues.flatMap((i) => (i.code === "unrecognized_keys" ? i.keys : []))).toEqual([misspelt]);
  });

  it("control: accepts the table as it is spelt", () => {
    expect(treeSchema.safeParse(rawTree()).success).toBe(true);
  });
});
