import type { Snapshot } from "../check.ts";
import { parsePackage } from "../../../shared/src/__tests__/read-root.ts";
import { edit, withDesignList, withFile, withoutFile, withoutTree } from "./fixtures.ts";

interface Plant {
  readonly apply: (s: Snapshot) => Snapshot;
  /** The path the red verdict must name; absent for a silent plant. */
  readonly offender?: string;
}

const addFile = (path: string, content: string): Plant => ({ apply: (s) => withFile(s, path, content), offender: path });
const quiet = (apply: Plant["apply"]): Plant => ({ apply });
const unitFile = (path: string, spec: string): Plant => addFile(path, `import "${spec}";\n`);

const assertFound = (text: string, needle: string): void => {
  if (!text.includes(needle)) throw new Error(`plant text not found: ${needle}`);
};
const replaceOnce = (needle: string, by: string) => (text: string): string => {
  assertFound(text, needle);
  if (text.indexOf(needle) !== text.lastIndexOf(needle)) throw new Error(`plant text is not unique: ${needle}`);
  return text.replace(needle, by);
};

const withScript = (name: string, text: string) => (source: string): string => {
  const parsed = parsePackage(source);
  return `${JSON.stringify({ ...parsed, scripts: { ...parsed.scripts, [name]: text } }, null, 2)}\n`;
};

const BOOK_PATH = "arch/v3/interfaces.md";
/** The line of `module-tree.json` in the list of the design files says another hash than its file has. */
const staleDesignList = (s: Snapshot): Snapshot =>
  edit(s, "arch/v3/design-files.sha256", (list) => list.replace(/^[0-9a-f]{64}(?=  module-tree\.json$)/m, "0".repeat(64)));
/** A mark, with the empty line after it, under the first section heading of the book; the list is not touched. */
const markedBook = (s: Snapshot): Snapshot => edit(s, BOOK_PATH, (t) => t.replace(/^(## .*\n\n)/m, "$1Landed: `compiler/base/src/index.ts`\n\n"));

const RIDERS = "arch/v3/rider-paths.json";
/** The first row of the rider paths (ST-17, place `tools/arch`) with its paths replaced. */
const firstRiderPaths = (s: Snapshot, paths: string): Snapshot =>
  withDesignList(edit(s, RIDERS, (t) => t.replace(/"paths": \[[^\]]*\]/, `"paths": ${paths}`)));

export const plants: Readonly<Record<string, Plant>> = {
  "base-imports-spec": unitFile("compiler/base/src/findings/leak.ts", "@kaninabe/spec"),
  "expr-imports-base": quiet((s) => withFile(s, "compiler/expr/src/uses-base.ts", 'import type { Y } from "@kaninabe/base";\n')),
  "spec-names-unknown-unit": unitFile("compiler/lower/src/schema/uses-nope.ts", "@kaninabe/spec/nope"),
  "spec-names-known-unit": quiet((s) => withFile(s, "compiler/lower/src/schema/uses-syntax.ts", 'import "@kaninabe/spec/syntax";\n')),
  "entry-imported-without-file": unitFile("packages/hosts/next/src/uses-engine.ts", "@kaninabe/runtime/engine"),
  "entry-imported-with-file": quiet((s) =>
    withFile(withFile(s, "packages/runtime/src/engine/index.ts", "export {};\n"), "packages/hosts/next/src/uses-engine.ts", 'import "@kaninabe/runtime/engine";\n'),
  ),
  "rootless-module-imported": unitFile("packages/runtime/src/uses-contract.ts", "@kaninabe/contract"),
  "rooted-module-imported": quiet((s) => withFile(s, "packages/hosts/next/src/uses-runtime.ts", 'import "@kaninabe/runtime";\n')),
  "schema-imports-query": addFile("compiler/lower/src/schema/uses-query.ts", 'import "../query/index.ts";\n'),
  "query-imports-access": quiet((s) => withFile(s, "compiler/lower/src/query/uses-access.ts", 'import "../access/index.ts";\n')),
  "locks-imports-spec": unitFile("compiler/lower/src/locks/uses-spec.ts", "@kaninabe/spec"),
  "schema-imports-spec": quiet((s) => withFile(s, "compiler/lower/src/schema/uses-spec.ts", 'import "@kaninabe/spec";\n')),
  "syntax-imports-expr": unitFile("compiler/spec/src/syntax/uses-expr.ts", "@kaninabe/expr"),
  "syntax-imports-base": quiet((s) => withFile(s, "compiler/spec/src/syntax/uses-base.ts", 'import "@kaninabe/base";\n')),
  "tools-import-base": {
    apply: (s) => edit(s, "tools/arch/src/run.ts", (t) => `import "@kaninabe/base";\n${t}`),
    offender: "tools/arch/src/run.ts",
  },
  "tools-import-sibling": quiet((s) => withFile(s, "tools/arch/src/other.ts", 'import { run } from "./run.ts";\nrun();\n')),
  "tools-spawns-process": {
    apply: (s) => edit(s, "tools/arch/src/run.ts", (t) => `import { spawnSync } from "node:child_process";\n${t}`),
    offender: "tools/arch/src/run.ts",
  },
  "boundary-spawns-process": quiet((s) => withFile(s, "tools/arch/src/node-io.ts", 'import { spawnSync } from "node:child_process";\n')),
  "relative-into-other-module": {
    apply: (s) => withFile(s, "compiler/base/src/reach.ts", 'export * from "../../expr/src/index.ts";\n'),
    offender: "compiler/base/src/reach.ts",
  },
  "relative-inside-unit": quiet((s) =>
    withFile(withFile(s, "compiler/lower/src/schema/other.ts", "export const a = 1;\n"), "compiler/lower/src/schema/helper.ts", 'import "./other.ts";\n'),
  ),
  "source-imports-test-file": unitFile("compiler/lower/src/schema/uses-helper.ts", "./__tests__/helper.ts"),
  "test-imports-test-file": quiet((s) => withFile(s, "compiler/lower/src/schema/__tests__/uses-helper.test.ts", 'import "./helper.ts";\nimport "../../__tests__/world.ts";\n')),
  "source-imports-computed-name": addFile("compiler/lower/src/schema/loads.ts", "export const load = async (name: string): Promise<unknown> => import(name);\n"),
  "source-imports-literal-name": quiet((s) => withFile(s, "compiler/lower/src/schema/loads.ts", 'export const load = async (): Promise<unknown> => import("./index.ts");\n')),
  "source-imports-unlisted-name": unitFile("compiler/expr/src/uses-unlisted.ts", "unlisted"),
  "source-imports-listed-package": quiet((s) => withFile(edit(s, "package.json", (t) => JSON.stringify({ ...parsePackage(t), dependencies: { listed: "1.0.0" } })), "compiler/expr/src/uses-listed.ts", 'import "listed";\n')),
  "require-call": addFile("compiler/expr/src/r.ts", 'const b = require("node:fs");\n'),
  "node-builtin-import": quiet((s) => withFile(s, "compiler/expr/src/fs.ts", 'import "node:fs";\n')),
  "solver-removed": { apply: (s) => withoutTree(s, "compiler/solver"), offender: "compiler/solver" },
  "solver-gains-test": quiet((s) => withFile(s, "compiler/solver/src/__tests__/a.test.ts", "export {};\n")),
  "unlisted-module-dir": addFile("compiler/newmod/src/index.ts", "export {};\n"),
  "contract-gains-file": quiet((s) => withFile(s, "packages/contract/src/extra.ts", "export {};\n")),
  "artifact-folder-removed": { apply: (s) => withoutTree(s, "compiler/base/src/artifact"), offender: "compiler/base/src/artifact" },
  "artifact-gains-test": quiet((s) => withFile(s, "compiler/base/src/artifact/__tests__/a.test.ts", "export {};\n")),
  "artifact-index-removed": {
    apply: (s) => withFile(withoutFile(s, "compiler/base/src/artifact/index.ts"), "compiler/base/src/artifact/x.ts", "export {};\n"),
    offender: "compiler/base/src/artifact",
  },
  "artifact-index-edited": quiet((s) => edit(s, "compiler/base/src/artifact/index.ts", () => "export const a = 1;\n")),
  "base-spec-removed": { apply: (s) => withoutFile(s, "compiler/base/SPEC.md"), offender: "compiler/base/SPEC.md" },
  "tools-tsconfig-edited": quiet((s) => edit(s, "tools/tsconfig.json", () => '{ "compilerOptions": {} }\n')),
  "base-spec-heading-edited": quiet((s) => edit(s, "compiler/base/SPEC.md", () => "# base module\n")),
  "root-tsconfig-edited": { apply: (s) => edit(s, "tsconfig.json", (t) => `${t} `), offender: "tsconfig.json" },
  "book-cell-edited": {
    apply: (s) => edit(s, "arch/v3/interfaces.md", replaceOnce("`packages/contract` | public", "`packages/contract` | internal")),
    offender: "arch/v3/interfaces.md",
  },
  "v3-test-calls-vitest": {
    apply: (s) => edit(s, "package.json", withScript("v3:test", "npx vitest run -c vitest.v3.config.mts")),
    offender: "package.json",
  },
  "plain-script-edited": quiet((s) => edit(s, "package.json", withScript("quiet", "npx vitest run"))),
  "book-prose-edited": quiet((s) => withDesignList(edit(s, BOOK_PATH, replaceOnce("**Unit rules** (same file)", "**Unit rules** (the same file)")))),
  "gate-table-unimported": {
    apply: (s) => edit(s, "tools/gate/src/main.ts", () => "export const main = (): number => 0;\n"),
    offender: "tools/gate/src",
  },
  "gate-main-edited": quiet((s) => edit(s, "tools/gate/src/main.ts", (t) => `${t}// edited\n`)),
  "readme-row-edited": { apply: (s) => edit(s, "tools/README.md", (t) => t.replace("`arch check`", "`arch verify`")), offender: "tools/README.md" },
  "tools-notes-added": quiet((s) => withFile(s, "tools/notes.md", "A note beside the list.\n")),
  "script-without-row": addFile("scripts/new-tool.sh", "echo new\n"),
  "script-list-added": quiet((s) => withFile(s, "scripts/new-list.tsv", "a\tb\n")),
  "table-removed": { apply: (s) => withoutFile(s, "tools/quiet/src/commands.table.ts"), offender: "tools/quiet/src/commands.table.ts" },
  "table-edited": quiet((s) => edit(s, "tools/quiet/src/commands.table.ts", (t) => `${t}// edited\n`)),
  "design-hash-stale": { apply: staleDesignList, offender: "arch/v3/design-files.sha256" },
  "design-hash-marked": quiet(markedBook),
  "rider-path-of-other-place": { apply: (s) => firstRiderPaths(s, '["tools/gate/**"]'), offender: RIDERS },
  "rider-path-of-place": quiet((s) => firstRiderPaths(s, '["tools/arch/**"]')),
};
