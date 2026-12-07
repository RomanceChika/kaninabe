/**
 * One row per check of `arch check`, each with its plant pair (brief S0-1a, 4.6).
 *
 * A plant is a named, small change to a snapshot of a correct tree. The `red` plant must make the check fire; the
 * `silent` plant is its nearest twin that must make nothing fire. The plants themselves live beside the tests
 * (`tools/arch/src/__tests__/plants.ts`); a row whose plant names do not resolve is red in the plant meta-test.
 */
export const checkRows = [
  { id: "import-not-in-table", summary: "an import between modules that the importer's row does not list", red: "base-imports-spec", silent: "expr-imports-base" },
  { id: "unit-name-not-in-table", summary: "`@kaninabe/<module>/<name>` where `<name>` is no unit of that module (reported alone: the name is not in the table)", red: "spec-names-unknown-unit", silent: "spec-names-known-unit" },
  { id: "unit-import-not-in-table", summary: "an import between units of one module that `unitImports` does not list", red: "schema-imports-query", silent: "query-imports-access" },
  { id: "unit-ban", summary: "an import that `unitBans` lists", red: "locks-imports-spec", silent: "schema-imports-spec" },
  { id: "library-unit-import", summary: "a library unit importing a module its row does not list", red: "syntax-imports-expr", silent: "syntax-imports-base" },
  { id: "tools-import-module", summary: "any `@kaninabe/*` specifier in tools/", red: "tools-import-base", silent: "tools-import-sibling" },
  { id: "relative-escape", summary: "a relative specifier that leaves the importing module's directory", red: "relative-into-other-module", silent: "relative-inside-unit" },
  { id: "require-used", summary: "`require` of a string literal", red: "require-call", silent: "node-builtin-import" },
  { id: "dir-missing", summary: "a module row whose directory has no tracked file", red: "solver-removed", silent: "solver-gains-test" },
  { id: "dir-outside-table", summary: "a tracked file under compiler/, packages/ or conformance/ that is in no module directory", red: "unlisted-module-dir", silent: "contract-gains-file" },
  { id: "unit-folder-missing", summary: "a unit of the table without a folder", red: "artifact-folder-removed", silent: "artifact-gains-test" },
  { id: "unit-index-missing", summary: "a unit folder without `index.ts`", red: "artifact-index-removed", silent: "artifact-index-edited" },
  { id: "spec-missing", summary: "a module without `SPEC.md`", red: "base-spec-removed", silent: "base-spec-heading-edited" },
  { id: "generated-drift", summary: "a file `arch sync` writes that differs from what it would write now", red: "root-tsconfig-edited", silent: "tools-tsconfig-edited" },
  { id: "book-table-drift", summary: "the `module-table` block of the book differs from the table printed from the tree", red: "book-cell-edited", silent: "book-prose-edited" },
  { id: "v3-script-direct", summary: "a root script named `v3:*` whose text is not `node tools/quiet/src/cli.ts <its own name>`", red: "v3-test-calls-vitest", silent: "plain-script-edited" },
] as const;

export type CheckId = (typeof checkRows)[number]["id"];

export interface CheckRow {
  readonly id: string;
  readonly summary: string;
  readonly red: string;
  readonly silent: string;
}

/** The ids of the rows that lack a usable plant pair: a name that is empty or unknown, or one plant used for both roles. */
export const rowsWithoutPlantPair = (rows: readonly CheckRow[], plantNames: ReadonlySet<string>): string[] =>
  rows
    .filter((r) => !plantNames.has(r.red) || !plantNames.has(r.silent) || r.red === r.silent)
    .map((r) => r.id);
