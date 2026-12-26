import { globMatches } from "./glob.ts";

/** The forms of the files of a module, from its directory in the table of modules (ST-221). */
export const MODULE_FILES: readonly string[] = Object.freeze(["SPEC.md", "tsconfig.json", "src/**/*.ts"]);

/** The forms of the other files of the v3 tree, from the root (ST-221). */
export const TREE_FILES: readonly string[] = Object.freeze([
  "compiler/package.json",
  "packages/package.json",
  "conformance/package.json",
  "packages/contract/plan-shape.json",
  "compiler/spec/src/syntax/js-yaml.d.ts",
  "tools/checks.table.ts",
  "tools/git-boundaries.table.ts",
  "tools/lint-limits.table.ts",
  "tools/outside.table.ts",
  "tools/__tests__/**/*.ts",
  "tools/*/src/**/*.ts",
  "tools/*/src/**/__tests__/**/*.mjs",
  "tools/arch/src/eslint.config.mjs",
  "tools/arch/src/eslint.cautions.config.mjs",
  "tools/**/*.json",
  "tools/**/*.md",
  "tools/**/*.tsv",
  "tools/**/*.txt",
  "tools/**/*.yaml",
  "tools/**/*.yml",
]);

const TREES = ["compiler", "packages", "conformance", "tools"];

/** The only characters of a path of the v3 tree, next to the `/` between its names. */
const CHARACTERS = /^[A-Za-z0-9._/-]+$/;

/** The names of a folder or a file that no `.ts` path of the v3 tree has: one that starts with a dot, and the two folders of other package managers. */
const isRefusedName = (name: string): boolean => name.startsWith(".") || name === "bower_components" || name === "jspm_packages";

/** Whether TypeScript takes the file for a declaration file: `a.d.ts`, and `a.d.b.ts` too. Each one is named in `TREE_FILES`. */
const isDeclaration = (path: string): boolean => path.endsWith(".ts") && path.slice(path.lastIndexOf("/")).includes(".d.");

/** Whether a path is outside the v3 tree or of one of its forms. `dirs` are the directories of the modules. */
export const hasTreeForm = (path: string, dirs: readonly string[]): boolean => {
  const names = path.split("/");
  if (!TREES.some((tree) => tree === names[0])) return true;
  if (!CHARACTERS.test(path)) return false;
  if (isDeclaration(path)) return TREE_FILES.includes(path);
  if (path.endsWith(".ts") && names.some(isRefusedName)) return false;
  const forms = [...TREE_FILES, ...dirs.flatMap((dir) => MODULE_FILES.map((form) => `${dir}/${form}`))];
  return forms.some((form) => globMatches(form, path));
};
