import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { afterAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { pathTableOf } from "../../../shared/src/path-class.ts";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { treeSchema } from "../../../shared/src/schemas.ts";
import type { Architecture } from "../../../shared/src/schemas.ts";
import { importFindings } from "../edges.ts";
import type { Finding } from "../finding.ts";
import { sync } from "../sync.ts";
import { architecture, checkAll, greenSnapshot, withFile } from "./fixtures.ts";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const temp: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "entries-"));
  temp.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of temp) rmSync(dir, { recursive: true, force: true });
});

const EXPECTED: Readonly<Record<string, readonly string[]>> = {
  contract: ["plan", "test-data"],
  pipeline: ["plan-rows", "check-rows", "targets", "engine"],
  runtime: ["engine", "actor", "actor/wire", "actor/forge", "executor", "entry", "permission", "refusal", "result", "ports", "log", "route", "input", "url", "datetime", "markdown"],
  "host-next": ["defense", "gate", "navigation", "navigation/client", "response", "redirect", "fetch", "session", "cron"],
  testkit: ["db", "stack", "fakes", "suites", "oracle", "contract-suites", "http", "vitest-preset"],
};

describe("the entries of the real table", () => {
  it("holds exactly the entries the book gives to five modules, and none to the others", () => {
    const got = Object.fromEntries(architecture.tree.modules.filter((m) => (m.entries ?? []).length > 0).map((m) => [m.name, m.entries]));
    expect(got).toEqual(EXPECTED);
  });
});

/** The real table with the entries of `contract` replaced. */
const treeWith = (entries: unknown, units: string[] = []): unknown => {
  const tree: { modules: Record<string, unknown>[] } = z.looseObject({ modules: z.array(z.looseObject({})) }).parse(JSON.parse(readRoot("arch/v3/module-tree.json")));
  const modules = tree.modules.map((m) => (m["name"] === "contract" ? { ...m, units, ...(entries === undefined ? {} : { entries }) } : m));
  return { ...tree, modules };
};

/** `[label, entries, units of contract]`: each is one change away from a control below. */
const BAD: [string, unknown, string[]][] = [
  ["an upper-case letter", ["Plan"], []],
  ["an underscore", ["test_data"], []],
  ["an empty name", [""], []],
  ["a leading slash", ["/plan"], []],
  ["a trailing slash", ["plan/"], []],
  ["an empty word between slashes", ["actor//wire"], []],
  ["a relative step", [".."], []],
  ["a name twice", ["plan", "plan"], []],
  ["the name of a unit of the module", ["plan"], ["plan"]],
  ["no list", "plan", []],
];
const GOOD: [string, unknown, string[]][] = [
  ["no list", undefined, []],
  ["an empty list", [], []],
  ["words joined by - and /", ["test-data", "actor/wire", "v2"], []],
  ["an entry and a unit of different names", ["plan"], ["other"]],
];

/** Runs the real `module-tree-check.py` on a table; the lines that name an entry rule are what these tests are about. */
const python = (tree: unknown): { status: number | null; out: string } => {
  const file = path.join(tempDir(), "module-tree.json");
  writeFileSync(file, JSON.stringify(tree));
  const run = spawnSync("python3", ["arch/v3/module-tree-check.py", file], { cwd: ROOT, encoding: "utf8" });
  return { status: run.status, out: run.stdout };
};

describe("the form of an entry name, in the schema of arch", () => {
  it.each(BAD)("is red on %s", (_label, entries, units) => {
    expect(treeSchema.safeParse(treeWith(entries, units)).success).toBe(false);
  });

  it.each(GOOD)("control: accepts %s", (_label, entries, units) => {
    expect(treeSchema.safeParse(treeWith(entries, units)).success).toBe(true);
  });
});

describe("the form of an entry name, in module-tree-check.py", () => {
  it.each(BAD)("is red on %s", (_label, entries, units) => {
    const run = python(treeWith(entries, units));
    expect(run.status).toBe(1);
    expect(run.out).toMatch(/VIOLATION .*entry.* contract/);
  });

  it.each(GOOD)("control: says nothing about entries for %s", (_label, entries, units) => {
    expect(python(treeWith(entries, units)).out).not.toMatch(/VIOLATION .*entry/);
  });

  it("control: is green on the committed table", () => {
    expect(python(JSON.parse(readRoot("arch/v3/module-tree.json"))).status).toBe(0);
  });
});

const judge = (file: string, specifier: string, files: readonly string[]): Finding[] =>
  importFindings(file, `import "${specifier}";\n`, { architecture, table: pathTableOf(architecture), files: new Set(files) });
const ENGINE = "packages/runtime/src/engine/index.ts";

describe("an import of an entry", () => {
  it("is silent from a module that may import the module, when the file of the entry is there", () => {
    expect(judge("packages/hosts/next/src/a.ts", "@kaninabe/runtime/engine", [ENGINE])).toEqual([]);
  });

  it("is red like an import of the module from a module that may not import it", () => {
    expect(judge("compiler/base/src/a.ts", "@kaninabe/runtime/engine", [ENGINE]).map((f) => f.check)).toEqual(["import-not-in-table"]);
  });

  it("is red on a name that is neither a unit nor an entry", () => {
    expect(judge("packages/hosts/next/src/a.ts", "@kaninabe/runtime/nope", [ENGINE]).map((f) => f.check)).toEqual(["unit-name-not-in-table"]);
  });

  it("is red when the file of the entry is missing, and names the importing file and the specifier", () => {
    const found = judge("packages/hosts/next/src/a.ts", "@kaninabe/runtime/actor/wire", ["packages/runtime/src/actor/wire.ts"]);
    expect(found.map((f) => [f.check, f.path])).toEqual([["entry-file-missing", "packages/hosts/next/src/a.ts"]]);
    expect(found[0]?.message).toContain("@kaninabe/runtime/actor/wire");
  });

  it("control: the same import is silent with the file", () => {
    expect(judge("packages/hosts/next/src/a.ts", "@kaninabe/runtime/actor/wire", ["packages/runtime/src/actor/wire/index.ts"])).toEqual([]);
  });

  it("is judged by the module rules for a unit that bans the module, and by no rule between units", () => {
    expect(judge("compiler/emit/src/migrations/a.ts", "@kaninabe/contract/plan", ["packages/contract/src/plan/index.ts"]).map((f) => f.check)).toContain("unit-ban");
  });
});

describe("a table with entries", () => {
  it("asks for no folder, no index and no unit rule: a tree without any entry file is green", () => {
    expect(checkAll(greenSnapshot())).toEqual([]);
    expect(Object.keys(greenSnapshot()).filter((p) => p === ENGINE)).toEqual([]);
  });

  it("control: a unit of the table without its folder is still red", () => {
    const s = Object.fromEntries(Object.entries(greenSnapshot()).filter(([p]) => !p.startsWith("compiler/base/src/artifact/")));
    expect(checkAll(s).map((f) => f.check)).toContain("unit-folder-missing");
  });

  it("reads the files of the snapshot: the finding goes when the entry file is added", () => {
    const s = withFile(greenSnapshot(), "packages/hosts/next/src/a.ts", 'import "@kaninabe/runtime/engine";\n');
    expect(checkAll(s).map((f) => f.check)).toEqual(["entry-file-missing"]);
    expect(checkAll(withFile(s, ENGINE, "export {};\n"))).toEqual([]);
  });

  it("gets no paths row and no alias row from a module without entries", () => {
    const none: Architecture = { ...architecture, tree: { ...architecture.tree, modules: architecture.tree.modules.map((m) => ({ ...m, entries: [] })) } };
    expect(sync(none)["vitest.v3.aliases.json"]).not.toContain("@kaninabe/runtime/");
    expect(sync(architecture)["vitest.v3.aliases.json"]).toContain(`"@kaninabe/runtime/engine": "${ENGINE}"`);
  });
});

/**
 * A copy of the names only: the committed tsconfig.base.json, a stand-in for the workspace package of `framework/` (which exports
 * `./engine`), and, when asked, the file of the entry.
 */
const resolveEngine = (entryFile: "present" | "absent"): string | undefined => {
  const dir = tempDir();
  const write = (file: string, text: string): void => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), text);
  };
  write("tsconfig.base.json", readRoot("tsconfig.base.json"));
  write("package.json", '{ "type": "module" }');
  write("node_modules/@kaninabe/runtime/package.json", '{ "name": "@kaninabe/runtime", "type": "module", "exports": { "./engine": "./framework-engine.ts" } }');
  write("node_modules/@kaninabe/runtime/framework-engine.ts", "export {};\n");
  write("packages/hosts/next/src/a.ts", "export {};\n");
  if (entryFile === "present") write(ENGINE, "export {};\n");
  const config = ts.getParsedCommandLineOfConfigFile(path.join(dir, "tsconfig.base.json"), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} });
  if (config === undefined) throw new Error("no config");
  const found = ts.resolveModuleName("@kaninabe/runtime/engine", path.join(dir, "packages/hosts/next/src/a.ts"), config.options, ts.sys, undefined, undefined, ts.ModuleKind.ESNext);
  return found.resolvedModule && path.relative(dir, found.resolvedModule.resolvedFileName);
};

describe("the types of an entry", () => {
  it("resolves to the file of the entry under packages/, not to the workspace package of framework/", () => {
    expect(resolveEngine("present")).toBe(ENGINE);
  });

  it("control: without the file the name falls back to the other package, which is what arch check must stop", () => {
    expect(resolveEngine("absent")).toBe("node_modules/@kaninabe/runtime/framework-engine.ts");
  });
});
