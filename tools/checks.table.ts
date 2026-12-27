/**
 * One row per check of `arch check`, each with its plant pair (brief S0-1a, 4.6).
 *
 * A plant is a named, small change to a snapshot of a correct tree. The `red` plant must make the check fire; the
 * `silent` plant is its nearest twin that must make nothing fire. The plants themselves live beside the tests
 * (`tools/arch/src/__tests__/plants.ts`); a row whose plant names do not resolve is red in the plant meta-test.
 */
export const checkRows = [
  { id: "import-not-in-table", summary: "an import between modules that the importer's row does not list", red: "base-imports-spec", silent: "expr-imports-base" },
  { id: "unit-name-not-in-table", summary: "`@kaninabe/<module>/<name>` where `<name>` is neither a unit nor an entry of that module (reported alone: the name is not in the table)", red: "spec-names-unknown-unit", silent: "spec-names-known-unit" },
  { id: "entry-file-missing", summary: "an import of an entry of the table whose file `<dir>/src/<entry>/index.ts` does not exist", red: "entry-imported-without-file", silent: "entry-imported-with-file" },
  { id: "module-root-not-in-table", summary: "an import of `@kaninabe/<module>` where the table says the module has no root entry (`root: false`)", red: "rootless-module-imported", silent: "rooted-module-imported" },
  { id: "unit-import-not-in-table", summary: "an import between units of one module that `unitImports` does not list", red: "schema-imports-query", silent: "query-imports-access" },
  { id: "unit-ban", summary: "an import that `unitBans` lists", red: "locks-imports-spec", silent: "schema-imports-spec" },
  { id: "library-unit-import", summary: "a library unit importing a module its row does not list", red: "syntax-imports-expr", silent: "syntax-imports-base" },
  { id: "tools-import-module", summary: "an import in tools/ that names `@kaninabe/*`, a path into a module or into what the build writes of one, a path out of the repository, an absolute path, a URL other than `node:<name>`, a name that is no relative path and has a part `.` or `..`, or a name with other characters than letters, digits, `_`, `.`, `-`, `/` (one `/` at a time in a relative path; besides them only the `@` that starts a scope and the `:` of `node:`)", red: "tools-import-base", silent: "tools-import-sibling" },
  {
    id: "tools-git-boundary",
    summary: "a duplicate, untracked or missing path in `tools/git-boundaries.table.ts`, or a direct import, type import, re-export or literal dynamic import of `child_process` or `node:child_process` in a `tools/` source outside `__tests__/` whose exact path is absent from the table",
    red: "tools-spawns-process",
    silent: "boundary-spawns-process",
  },
  { id: "relative-escape", summary: "a relative specifier that leaves the importing module's directory", red: "relative-into-other-module", silent: "relative-inside-unit" },
  { id: "test-file-import", summary: "a file of a module outside `__tests__/` that imports a file under a `__tests__/` folder, in any form of import that the check reads (type-only ones, `declare module` and `/// <reference ... />` too)", red: "source-imports-test-file", silent: "test-imports-test-file" },
  { id: "import-name-form", summary: "a file of a module outside `__tests__/` that imports a name that is no string literal, or is no relative path (with one `/` between its names), `node:<name>` or package name in plain characters (letters, digits, `_`, `.`, `-`, `/`; besides them only the `@` that starts a scope and the `:` of `node:`)", red: "source-imports-computed-name", silent: "source-imports-literal-name" },
  { id: "import-name-unknown", summary: "a file of a module, a test too, that imports a name which is no relative path of letters, digits, `_`, `.`, `-` and one `/` between them, no part of Node written `node:<name>`, no `@kaninabe/*` and no package that the root `package.json` lists with a version, or that has a part `.` or `..` after the name of a package; the check reads the name, not what is installed under it", red: "source-imports-unlisted-name", silent: "source-imports-listed-package" },
  { id: "require-used", summary: "`require` of a string literal", red: "require-call", silent: "node-builtin-import" },
  { id: "dir-missing", summary: "a module row whose directory has no tracked file", red: "solver-removed", silent: "solver-gains-test" },
  { id: "dir-outside-table", summary: "a tracked file under compiler/, packages/ or conformance/ that is in no module directory", red: "unlisted-module-dir", silent: "contract-gains-file" },
  { id: "unit-folder-missing", summary: "a unit of the table without a folder", red: "artifact-folder-removed", silent: "artifact-gains-test" },
  { id: "unit-index-missing", summary: "a unit folder without `index.ts`", red: "artifact-index-removed", silent: "artifact-index-edited" },
  { id: "spec-missing", summary: "a module without `SPEC.md`", red: "base-spec-removed", silent: "base-spec-heading-edited" },
  { id: "generated-drift", summary: "a file `arch sync` writes that differs from what it would write now", red: "root-tsconfig-edited", silent: "tools-tsconfig-edited" },
  { id: "book-table-drift", summary: "the `module-table` block of the book differs from the table printed from the tree", red: "book-cell-edited", silent: "book-prose-edited" },
  { id: "v3-script-direct", summary: "a root script named `v3:*` whose text is not `node tools/quiet/src/cli.ts <its own name>`", red: "v3-test-calls-vitest", silent: "plain-script-edited" },
  { id: "commands-impl", summary: "a program of `tools/` that is not in the tables of `tools/arch/src/tables.ts`, whose sources import no `commands.table.ts`, or whose table names a command twice (a missing or an extra handler is a type error)", red: "gate-table-unimported", silent: "gate-main-edited" },
  { id: "tools-readme-drift", summary: "`tools/README.md` differs from what `arch sync` writes from the tables of the tools", red: "readme-row-edited", silent: "tools-notes-added" },
  { id: "outside-table", summary: "a tool of `scripts/`, `.githooks/`, `bin/` or the root scripts without a row of `tools/outside.table.ts` (or a row without its tool, or a `wraps` that is no program), over all tracked paths", red: "script-without-row", silent: "script-list-added" },
  { id: "commands-table-missing", summary: "a directory of `tools/` with `src/cli.ts` and no `src/commands.table.ts`", red: "table-removed", silent: "table-edited" },
  { id: "design-hash", summary: "a line of `arch/v3/design-files.sha256` whose hash is not the sha256 of its file (or, for the book, of its part), that is not `<64 hex digits>  <file name>`, that names a path (`/` or `..`), a file that is not tracked or a part the book does not have, a name listed twice, two lines without an empty line between them, an empty line at the end, a tracked file directly under `arch/v3/` or a part of the book without a line, a name that two of them share, a text that holds U+FFFD or cannot be read, lines of the book that are not in its order, or no list while there is such a file; the parts of the book are the text before its first section (`interfaces.md#start`) and each section (`interfaces.md#<number>`), without each run of mark lines outside code fences and the one empty line after it", red: "design-hash-stale", silent: "design-hash-marked" },
  { id: "rider-paths", summary: "a row of `arch/v3/rider-paths.json` whose place or host place is not the one of `arch/v3/work-units.json`, or with a path that is not, as written, a path of its place: `<dir>/**` of the module and the book for a module or a unit of it, `tools/<name>/**` and `tools/plants/<name>/**` for `tools/<name>`, none for any other place or for a module whose directory holds another module", red: "rider-path-of-other-place", silent: "rider-path-of-place" },
] as const;

export type CheckId = (typeof checkRows)[number]["id"];

export interface CheckRow {
  readonly id: string;
  readonly summary: string;
  readonly red: string;
  readonly silent: string;
}
