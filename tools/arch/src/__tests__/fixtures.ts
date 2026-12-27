import { createHash } from "node:crypto";
import { gitBoundaryRows } from "../../../git-boundaries.table.ts";
import { parsePackage, readRoot as root, readRootJson } from "../../../shared/src/__tests__/read-root.ts";
import { architectureSchema } from "../../../shared/src/schemas.ts";
import type { Architecture } from "../../../shared/src/schemas.ts";
import { readme } from "../readme.ts";
import { sync } from "../sync.ts";
import { tables } from "../tables.ts";
import { check } from "../check.ts";
import type { Finding, Snapshot } from "../check.ts";

export const architecture: Architecture = architectureSchema.parse({
  tree: readRootJson("arch/v3/module-tree.json"),
  gate: readRootJson("arch/v3/gate-data.json"),
});

const shellFiles = (): Record<string, string> => {
  const files: Record<string, string> = {};
  for (const m of architecture.tree.modules) {
    files[`${m.dir}/SPEC.md`] = `# ${m.name}\n`;
    files[`${m.dir}/src/index.ts`] = "export {};\n";
    for (const unit of m.units) files[`${m.dir}/src/${unit}/index.ts`] = "export {};\n";
  }
  return files;
};

/** The keys of the scripts of the root package.json of this repository: what says which rows of `outside` are script rows (the name of a row does not). */
const realKeys = new Set(Object.keys(parsePackage(root("package.json")).scripts));

/** The scripts of the root package.json of a correct tree: one key per script row of `outside`; the `v3:*` ones are what the check `v3-script-direct` wants. */
const rootScripts = (): Record<string, string> =>
  Object.fromEntries(
    tables.outside.filter((row) => realKeys.has(row.name)).map((row) => [row.name, row.name.startsWith("v3:") ? `node tools/quiet/src/cli.ts ${row.name}` : "node run.mjs"]),
  );

const rootPackage = (): string => `${JSON.stringify({ name: "kaninabe", scripts: rootScripts() }, null, 2)}\n`;

/** The files of the tools outside `tools/`, one per row of `outside` that names a path (the frozen ones are in a snapshot of a test only). */
const outsideFiles = (): Record<string, string> =>
  Object.fromEntries(tables.outside.filter((row) => !realKeys.has(row.name)).map((row) => [row.name, "# fixture\n"]));

/** The programs of `tools/`: a `cli.ts`, a `main.ts` that imports its table, and the table (the text of the table is not read). */
const programFiles = (): Record<string, string> =>
  Object.fromEntries(
    Object.keys(tables.programs).flatMap((name) => [
      [`tools/${name}/src/cli.ts`, 'import { main } from "./main.ts";\nmain();\n'],
      [`tools/${name}/src/main.ts`, 'import { commands } from "./commands.table.ts";\nexport const main = (): number => commands.length;\n'],
      [`tools/${name}/src/commands.table.ts`, "export const commands = [];\n"],
    ]),
  );

const DESIGN = "arch/v3/";
const DESIGN_LIST = "arch/v3/design-files.sha256";
const BOOK = "arch/v3/interfaces.md";
const FENCED = /(^```[^\n]*\n[\s\S]*?^```\n)/m;
const MARKS = /^(?:Landed: `[^`\s]+`(?:: `[^`\s]+`(?:, `[^`\s]+`)*)?\n)+\n?/gm;

/** The book without its mark lines, written apart from the check: the text outside the fences (the even pieces) loses each run of marks and one empty line. */
const unmarked = (book: string): string =>
  book
    .split(FENCED)
    .map((piece, index) => (index % 2 === 0 ? piece.replace(MARKS, "") : piece))
    .join("");

/** The parts of a design file that have a line each: the file itself, or the book (without its marks) cut before each section heading. */
const partsOf = (path: string, text: string): (readonly [string, string])[] => {
  const name = path.slice(DESIGN.length);
  if (path !== BOOK) return [[name, text]];
  return unmarked(text)
    .split(/^(?=## \d+\. )/m)
    .map((part) => [`${name}#${/^## (\d+)\. /.exec(part)?.[1] ?? "start"}`, part]);
};

/** The snapshot with the list of its design files: one line per file directly under `arch/v3/`, one per part of the book, an empty line between every two. */
export const withDesignList = (s: Snapshot): Snapshot => {
  const lines = Object.entries(s)
    .filter(([path]) => path.startsWith(DESIGN) && !path.slice(DESIGN.length).includes("/") && path !== DESIGN_LIST)
    .flatMap(([path, text]) => partsOf(path, text))
    .map(([name, text]) => `${createHash("sha256").update(text, "utf8").digest("hex")}  ${name}`);
  return { ...s, [DESIGN_LIST]: `${lines.join("\n\n")}\n` };
};

/** A tracked-file snapshot of a correct tree: the design files and their list, the files `arch sync` writes, 22 shells, the root package.json, the programs of tools/ with the tool list, and one file of each tool outside tools/. */
const trackedFiles = (): Record<string, string> => ({
  ...Object.fromEntries(gitBoundaryRows.map(({ path }) => [path, "export {};\n"])),
  "arch/v3/module-tree.json": root("arch/v3/module-tree.json"),
  "arch/v3/gate-data.json": root("arch/v3/gate-data.json"),
  "arch/v3/interfaces.md": root("arch/v3/interfaces.md"),
  "arch/v3/rider-paths.json": root("arch/v3/rider-paths.json"),
  "arch/v3/work-units.json": root("arch/v3/work-units.json"),
  ...sync(architecture),
  ...shellFiles(),
  "package.json": rootPackage(),
  ...programFiles(),
  ...outsideFiles(),
  "tools/README.md": readme(tables),
  "tools/arch/src/run.ts": "export const run = (): void => {};\n",
  "tools/tsconfig.json": "{}\n",
  // Frozen trees hold code that names modules and calls require; `arch check` must not read it (tracked files outside the v3 tree).
  "framework/runtime/src/legacy.ts": 'import "@kaninabe/spec";\nconst fs = require("node:fs");\n',
  "legacy/spec-tools/lib/old.ts": 'import "../../../compiler/spec/src/index.ts";\nimport "@kaninabe/lower/query";\n',
});

export const greenSnapshot = (): Record<string, string> => ({ ...withDesignList(trackedFiles()) });

export const withFile = (s: Snapshot, path: string, content: string): Snapshot => ({ ...s, [path]: content });

export const withoutFile = (s: Snapshot, path: string): Snapshot =>
  Object.fromEntries(Object.entries(s).filter(([name]) => name !== path));

export const withoutTree = (s: Snapshot, dir: string): Snapshot =>
  Object.fromEntries(Object.entries(s).filter(([path]) => path !== dir && !path.startsWith(`${dir}/`)));

export const edit = (s: Snapshot, path: string, change: (text: string) => string): Snapshot => {
  const text = s[path];
  if (text === undefined) throw new Error(`fixture has no ${path}`);
  return withFile(s, path, change(text));
};

/** `check` over a snapshot whose tracked paths are exactly its files (the second parameter of `check` has no default). */
export const checkAll = (s: Snapshot): Finding[] => check(s, Object.keys(s));
