import type { Linter } from "eslint";
import tseslint from "typescript-eslint";
import { lintLimits } from "../../../lint-limits.table.ts";
import arch from "../../../lint/src/index.ts";
import { carriedFiles, literal } from "./carried.ts";
import { SOURCES, TESTS, blocksOf, root } from "./rules.ts";

/** The rules on the code of the modules, without the tests: the four about SQL, and the one that lets a module get code only by an import. They take no value, so they have no row in the limits table. */
const modules: Linter.Config = {
  files: ["compiler", "packages", "conformance"].flatMap((tree) => SOURCES.map((pattern) => `${tree}/${pattern}`)),
  ignores: TESTS,
  languageOptions: { parser: tseslint.parser },
  plugins: { arch },
  rules: { "arch/value-in-sql": "error", "arch/sql-outside": "error", "arch/made-sql": "error", "arch/dynamic-sql": "error", "arch/import-only": "error" },
};

/** The failing configuration of the lint of the v3 tree: the rows of the limits table whose effect is `fail`, the rules on the code of the modules, and the carried files that it does not read (the files of the carry list that equal their source). */
export const failing = [
  { ignores: carriedFiles(root).map(literal) },
  ...blocksOf(lintLimits, "fail", "error").map((block) => ({ ...block, languageOptions: { parser: tseslint.parser }, plugins: { "@typescript-eslint": tseslint.plugin, arch } })),
  modules,
];

/** The configuration of the second run, which never fails: the rows of the limits table whose effect is `caution`. */
export const cautions = blocksOf(lintLimits, "caution", "warn").map((block) => ({ ...block, languageOptions: { parser: tseslint.parser } }));
