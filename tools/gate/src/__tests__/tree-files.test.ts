import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { ESLint } from "eslint";
import ts from "typescript";
import { afterAll, describe, expect, it } from "vitest";
import { failing } from "../../../arch/src/lint/config.ts";
import { readRoot, readRootJson } from "../../../shared/src/__tests__/read-root.ts";
import { freeze } from "../freeze.ts";
import { KINDS } from "../input.ts";
import { main } from "../main.ts";
import { MODULE_FILES, TREE_FILES } from "../tree-files.ts";
import { architecture, baseFiles, brief, fake, input } from "./support.ts";

const ROOT = path.resolve(import.meta.dirname, "../../../..");
const DIRS = architecture.tree.modules.map((m) => m.dir);

/** The paths that `gate freeze` refuses by the rule about the forms, in a PR of the kind stopper. */
const refused = (paths: readonly string[]): string[] =>
  freeze(input({ kind: "stopper", paths: [...paths] }), architecture).filter((f) => f.rule === "tree-file").map((f) => f.path);

describe("the forms of the files of the v3 tree (ST-221)", () => {
  it("holds exactly these forms", () => {
    expect([...MODULE_FILES]).toEqual(["SPEC.md", "tsconfig.json", "src/**/*.ts"]);
    expect([...TREE_FILES]).toEqual([
      "compiler/package.json", "packages/package.json", "conformance/package.json", "packages/contract/plan-shape.json", "compiler/spec/src/syntax/js-yaml.d.ts",
      "tools/checks.table.ts", "tools/git-boundaries.table.ts", "tools/lint-limits.table.ts", "tools/outside.table.ts",
      "tools/__tests__/**/*.ts", "tools/*/src/**/*.ts", "tools/*/src/**/__tests__/**/*.mjs", "tools/arch/src/eslint.config.mjs", "tools/arch/src/eslint.cautions.config.mjs",
      "tools/**/*.json", "tools/**/*.md", "tools/**/*.tsv", "tools/**/*.txt", "tools/**/*.yaml", "tools/**/*.yml",
    ]);
    expect([MODULE_FILES, TREE_FILES].map((list) => Object.isFrozen(list))).toEqual([true, true]);
  });

  it("is silent on every tracked file of the v3 tree", () => {
    const tracked = execFileSync("git", ["ls-files", "-z", "--", "compiler", "packages", "conformance", "tools"], { cwd: ROOT, encoding: "utf8" }).split("\0").filter((p) => p !== "");
    expect(tracked.length).toBeGreaterThan(700);
    expect(refused(tracked)).toEqual([]);
    expect(refused([...tracked, "compiler/base/src/a.js"])).toEqual(["compiler/base/src/a.js"]);
  });

  it("is silent on the forms of a module and of the tools", () => {
    const module = DIRS.flatMap((dir) => ["SPEC.md", "tsconfig.json", "src/index.ts", "src/a/b/c.ts", "src/a.table.ts", "src/d.ts", "src/a.d/b.ts", "src/a.d.b/c.ts", "src/a/__tests__/a.db.test.ts"].map((file) => `${dir}/${file}`));
    const tools = ["tools/checks.table.ts", "tools/__tests__/a.test.ts", "tools/new/src/a.ts", "tools/new/src/a/__tests__/tree/bin/a.mjs", "tools/new/SPEC.md", "tools/new/fixtures/a.json", "tools/new/src/__tests__/.github/a.yml", "tools/new/a.tsv", "tools/new/src/__tests__/a.txt", "tools/new/fixtures/a.yaml"];
    expect(freeze(input({ kind: "stopper", paths: [...module, ...tools] }), architecture)).toEqual([]);
  });

  it("asks nothing of the paths outside the v3 tree", () => {
    const paths = ["labs/a/b.tsx", "samples/a.js", "docs/rules/a.svg", ".github/a.sh", "tests/pr-gate/a.test.mjs", "vitest.v3.config.mts", "scripts/scan-pr-text.sh", ".githooks/pre-push"];
    expect(freeze(input({ kind: "stopper", paths }), architecture)).toEqual([]);
    expect(refused(["compilers/a.js", "toolsx/a.js", "legacy/tools/a.js", "framework/compiler/a.js"])).toEqual([]);
  });

  const ENDINGS = ["js", "jsx", "mjs", "cjs", "tsx", "mts", "cts", "d.ts", "d.test.ts", "d.d.ts", "d.mts", "d.cts", "ts.txt", "TS", "Ts", "ts ", "tsv", "sql", "json", "yaml", "yml", "md", "txt", "css", "html", "vue", "svelte", "astro", "mdx", "wasm", "node", "py", "sh", "rb", "gz", ""];
  it.each(ENDINGS)("is red on the ending %j in the sources of every module, for every kind", (ending) => {
    const paths = DIRS.flatMap((dir) => [`${dir}/src/a.${ending}`, `${dir}/src/a/__tests__/a.${ending}`]);
    for (const kind of KINDS) {
      const found = freeze(input({ kind, paths, reviewerLines: 2 }), architecture);
      expect(brief(found.filter((f) => f.rule === "tree-file")), kind).toEqual(paths.map((p) => `tree-file ${p}`));
      expect(brief(found.filter((f) => f.rule === "frozen-path")), kind).toEqual([]);
    }
  });

  it.each(["js", "jsx", "mjs", "cjs", "tsx", "mts", "cts", "d.ts", "d.test.ts", "TS", "sql", "sh", "py", "css", "html", ""])("is red on the ending %j in the sources of a tool, for every kind", (ending) => {
    const paths = [`tools/a.${ending}`, `tools/gate/a.${ending}`, `tools/gate/src/a.${ending}`, `tools/gate/src/a/b.${ending}`];
    for (const kind of KINDS) expect(brief(freeze(input({ kind, paths, reviewerLines: 2 }), architecture).filter((f) => f.rule === "tree-file")), kind).toEqual(paths.map((p) => `tree-file ${p}`));
  });

  it("is red on a name without an ending, and on a script module outside the tests of a tool", () => {
    const paths = [...DIRS.map((dir) => `${dir}/src/a`), "tools/gate/src/a", "tools/a", "tools/gate/src/eslint.config.mjs", "tools/arch/src/lint/eslint.config.mjs", "tools/arch/eslint.config.mjs", "tools/__tests__/a.mjs", "tools/gate/__tests__/a.mjs", "tools/gate/src/a__tests__/a.mjs"];
    expect(refused(paths)).toEqual(paths);
  });

  it("is red on a file of a module outside its places", () => {
    const paths = DIRS.flatMap((dir) => ["index.ts", "lib/a.ts", "srcs/a.ts", "__tests__/a.test.ts", "README.md", "spec.md", "a/SPEC.md", "src/SPEC.md", "src/tsconfig.json", "src/package.json", "tsconfig.build.json", "eslint.config.ts"].map((file) => `${dir}/${file}`));
    expect(refused(paths)).toEqual(paths);
    const packages = DIRS.filter((dir) => dir !== "conformance").map((dir) => `${dir}/package.json`);
    expect(refused(packages)).toEqual(packages);
  });

  it("is red on a package.json at every place in a module", () => {
    const paths = DIRS.flatMap((dir) => ["src/package.json", "src/a/package.json", "src/a/__tests__/package.json", "a/package.json"].map((file) => `${dir}/${file}`));
    expect(refused(paths)).toEqual(paths);
  });

  it("is red on a source of a tool outside its places, and on a folder of the trees that is no module", () => {
    const paths = ["tools/a.ts", "tools/a.table.ts", "tools/a.test.ts", "tools/gate/a.ts", "tools/gate/fixtures/a.ts", "tools/gate/srcs/a.ts", "tools/src/a.ts", "compiler/a.ts", "compiler/new/src/a.ts", "compiler/new/SPEC.md", "packages/src/a.ts", "packages/a.json", "compiler", "tools"];
    expect(refused(paths)).toEqual(paths);
  });

  it.each([".a.ts", ".a/b.ts", "a/.b/c.ts", ".ts", "bower_components/a.ts", "a/jspm_packages/b.ts"])("is red on %s in the sources of a module and of a tool", (file) => {
    const paths = [...DIRS.map((dir) => `${dir}/src/${file}`), `tools/gate/src/${file}`, `tools/__tests__/${file}`];
    expect(refused(paths)).toEqual(paths);
  });

  it("is red on a refused name above the sources of a tool", () => {
    const paths = ["tools/.new/src/a.ts", "tools/bower_components/src/a.ts", "tools/jspm_packages/src/a.ts"];
    expect(refused(paths)).toEqual(paths);
  });

  it("takes a file that is named by its path by the whole path only", () => {
    const paths = ["compiler/spec/src/js-yaml.d.ts", "compiler/base/src/syntax/js-yaml.d.ts", "compiler/spec/src/syntax/a/js-yaml.d.ts", "tools/gate/src/js-yaml.d.ts", "tools/gate/checks.table.ts", "compiler/base/plan-shape.json"];
    expect(refused(paths)).toEqual(paths);
  });

  it("is red on a directory of a module, and on its sources, as one entry", () => {
    const paths = [...DIRS, ...DIRS.map((dir) => `${dir}/src`), "tools/gate", "tools/gate/src"];
    expect(refused(paths)).toEqual(paths);
  });

  it("compares names as they are, without folding", () => {
    const paths = ["compiler/base/src/a.\uff54\uff53", "compiler/base/SRC/a.ts", "compiler/Base/src/a.ts", "tools/a.JSON", "tools/a.ts.", "compiler/base/src/a.ts~"];
    expect(refused(paths)).toEqual(paths);
  });

  /** The characters that a name may have: every other one is refused, wherever it stands in a path. */
  const ALLOWED = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789._-";
  const PRINTABLE = Array.from({ length: 95 }, (_, i) => String.fromCodePoint(32 + i));
  /** Paths with the character in the middle and at the end of the name of a file, and in the middle of the name of a folder. */
  const holding = (c: string): string[] => ["compiler/base/src", "tools/gate/src/__tests__"].flatMap((dir) => [`${dir}/a${c}b.ts`, `${dir}/a${c}.ts`, `${dir}/a${c}b/c.ts`]);

  it("is silent on every character that a name may have", () => {
    const allowed = PRINTABLE.filter((c) => ALLOWED.includes(c));
    expect(allowed).toHaveLength(65);
    expect(refused(allowed.flatMap(holding))).toEqual([]);
    expect(refused(["compiler/base/src/_a.ts", "compiler/base/src/-a/b.ts", "compiler/base/src/0.ts"])).toEqual([]);
  });

  it("is red on every other character, at the start, in the middle and at the end of a name", () => {
    const others = [...PRINTABLE.filter((c) => c !== "/" && !ALLOWED.includes(c)), "\n", "\t", "\u007f", "\u00a0", "\u00e9", "\u0301", "\u200b", "\ufeff", "\uff41", "\u65e5", "\u{1f600}"];
    expect(others).toHaveLength(40);
    for (const c of others) {
      const paths = [...holding(c), `compiler/base/src/${c}a.ts`, `compiler/base/src/${c}/a.ts`, `tools/${c}a/src/a.ts`, `tools/gate/src/__tests__/${c}a.mjs`, `tools/gate/${c}a.md`, ...["json", "tsv", "txt", "yaml", "yml"].map((ending) => `tools/gate/fixtures/a${c}b.${ending}`)];
      expect(refused(paths), JSON.stringify(c)).toEqual(paths);
    }
  });

  it("asks nothing of the characters of a path outside the v3 tree", () => {
    const paths = ["docs/rules/\u65e5 a.md", "labs/a b/c:d.ts", "samples/[a]/b+c.js"];
    expect(refused(paths)).toEqual([]);
  });

  it("is red on the characters that only a comparison without letter case takes for a letter", () => {
    const paths = ["\u212a", "\u017f"].flatMap(holding);
    expect(refused(paths)).toEqual(paths);
  });

  it("leaves a tree in other letter cases to the allowlist of the freeze, which refuses it", () => {
    const paths = ["Tools/gate/src/a.ts", "COMPILER/base/src/a.ts"];
    expect(brief(freeze(input({ kind: "stopper", paths }), architecture))).toEqual(paths.map((p) => `frozen-path ${p}`));
  });

  it("is red on the other endings of code in the tests of the tools", () => {
    const paths = ["js", "jsx", "cjs", "tsx", "mts", "cts", "d.ts", "MJS"].flatMap((ending) => [`tools/gate/src/__tests__/a.${ending}`, `tools/__tests__/a.${ending}`]);
    expect(refused(paths)).toEqual(paths);
  });

  it("judges by the list and the table of the base when the same diff changes them", () => {
    const added = ["tools/gate/src/a.sh", "compiler/new/src/a.ts"];
    expect(refused(["tools/gate/src/tree-files.ts", "architecture.json", "arch/v3/module-tree.json", ...added])).toEqual(added);
  });

  it("does not end green on a path of 20,000 folders", () => {
    const f = fake({ ...baseFiles(), "in.json": JSON.stringify({ kind: "stopper", paths: [`tools/${"a/".repeat(20_000)}a.sh`], bookSections: [], changedLines: 1, reviewerLines: 0 }) });
    expect(main(["freeze", "in.json"], f.io)).not.toBe(0);
    expect(f.out).not.toContain("gate freeze: green");
  });

  it("is silent on names that only look like a refused name", () => {
    expect(refused(["compiler/base/src/a.b.ts", "compiler/base/src/a./b.ts", "compiler/base/src/bower_components.ts", "compiler/base/src/jspm_packagesx/a.ts", "compiler/base/src/a_bower_components/a.ts"])).toEqual([]);
  });

  it("names a path once, by the first rule that refuses it, and keeps the other findings of the same diff", () => {
    const paths = ["README.md", "compiler/base/src/a.js", "tools/gate/.npmrc", "tools/node_modules/a.js", "compiler/base/src/a.ts", "tools/gate/src/a.sh", "compiler/new/src/a.ts", "compiler/new/.npmrc"];
    expect(brief(freeze(input({ kind: "stopper", paths }), architecture))).toEqual(["npm-file tools/gate/.npmrc", "npm-file tools/node_modules/a.js", "npm-file compiler/new/.npmrc", "tree-file compiler/base/src/a.js", "tree-file tools/gate/src/a.sh", "tree-file compiler/new/src/a.ts", "frozen-path README.md"]);
    expect(brief(freeze(input({ kind: "frozen-security-fix", paths: ["tools/gate/src/a.sh"], reviewerLines: 1 }), architecture))).toEqual(["tree-file tools/gate/src/a.sh", "reviewers (pr)", "security-fix-test (pr)"]);
  });

  it("is red through the command line", () => {
    const f = fake({ ...baseFiles(), "in.json": JSON.stringify({ kind: "stopper", paths: ["compiler/base/src/a.sh"], bookSections: [], changedLines: 1, reviewerLines: 0 }) });
    expect(main(["freeze", "in.json"], f.io)).toBe(1);
    expect(f.out).toEqual(["tree-file compiler/base/src/a.sh: compiler/base/src/a.sh has none of the forms that a file of the v3 tree may have (tools/gate/src/tree-files.ts)", "gate freeze: 1 finding(s)"]);
  });
});

describe("the samples of the forms, on the settings of the v3 tree (ST-221)", () => {
  const made: string[] = [];
  afterAll(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

  /** The endings of the forms that hold data or text. Every other form is code, so a new ending counts as code until it is named here. */
  const DATA = [".json", ".md", ".tsv", ".txt", ".yaml", ".yml"];
  /** The forms whose samples the last test below leaves out. */
  const LEFT_OUT = ["tools/*/src/**/__tests__/**/*.mjs", "tools/arch/src/eslint.config.mjs", "tools/arch/src/eslint.cautions.config.mjs", "compiler/spec/src/syntax/js-yaml.d.ts"];

  /** One path of each form of code: `**` as no folder and as two folders, every other `*` as the name `x`. */
  const samples = (forms: readonly string[]): string[] => [
    ...new Set(forms.filter((form) => !DATA.some((ending) => form.endsWith(ending))).flatMap((form) => ["", "a/b/"].map((folders) => form.replaceAll("**/", folders).replaceAll("*", "x")))),
  ];
  const moduleSamples = DIRS.flatMap((dir) => samples(MODULE_FILES).map((file) => `${dir}/${file}`));
  const treeSamples = samples(TREE_FILES);

  it("makes samples that have the forms", () => {
    expect(moduleSamples).toContain("compiler/emit/src/a/b/x.ts");
    expect(treeSamples).toEqual(expect.arrayContaining(["tools/x/src/a/b/__tests__/a/b/x.mjs", "tools/checks.table.ts", "compiler/spec/src/syntax/js-yaml.d.ts"]));
    expect(refused([...moduleSamples, ...treeSamples])).toEqual([]);
    expect(LEFT_OUT.filter((form) => !TREE_FILES.includes(form))).toEqual([]);
  });

  it("the rules of the entry of a module hold for every sample", async () => {
    const eslint = new ESLint({ cwd: ROOT, overrideConfigFile: true, overrideConfig: failing });
    const rulesOf = async (file: string): Promise<string[]> => {
      const config: unknown = await eslint.calculateConfigForFile(path.join(ROOT, file));
      return typeof config === "object" && config !== null && "rules" in config && typeof config.rules === "object" && config.rules !== null ? Object.keys(config.rules) : [];
    };
    const entry = await rulesOf("compiler/base/src/index.ts");
    expect(entry.length).toBeGreaterThan(5);
    for (const file of moduleSamples) expect(await rulesOf(file), file).toEqual(entry);
    for (const file of treeSamples) expect(await rulesOf(file), file).toContain("complexity");
    expect(await rulesOf("compiler/base/src/x.txt")).toEqual([]);
  });

  /** The files that one `tsconfig.json` takes, of the files given, on a made copy of the tree. */
  const taken = (config: string, files: readonly string[]): string[] => {
    const root = mkdtempSync(path.join(tmpdir(), "tree-files-"));
    made.push(root);
    for (const file of files) {
      mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      writeFileSync(path.join(root, file), "export {};\n");
    }
    writeFileSync(path.join(root, "tsconfig.base.json"), readRoot("tsconfig.base.json"));
    const parsed = ts.parseJsonConfigFileContent(readRootJson(config), ts.sys, path.dirname(path.join(root, config)));
    return parsed.fileNames.map((file) => path.relative(root, file)).sort();
  };

  it("the settings of a module take every sample of it", () => {
    for (const dir of DIRS) {
      const files = samples(MODULE_FILES).map((file) => `${dir}/${file}`);
      expect(files.length, dir).toBeGreaterThan(1);
      expect(taken(`${dir}/tsconfig.json`, files), dir).toEqual([...files].sort());
    }
  });

  it("the settings of the tools take the samples of the other forms", () => {
    const files = samples(TREE_FILES.filter((form) => !LEFT_OUT.includes(form)));
    expect(files.length).toBeGreaterThan(6);
    expect(taken("tools/tsconfig.json", files)).toEqual([...files].sort());
  });
});
