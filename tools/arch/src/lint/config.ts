import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Linter } from "eslint";
import tseslint from "typescript-eslint";
import { lintLimits } from "../../../lint-limits.table.ts";
import arch from "../../../lint/src/index.ts";
import { carriedFiles, literal } from "./carried.ts";
import { SOURCES, TESTS, blocksOf } from "./rules.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

/** The rules about SQL on the trees whose code makes or sends it. They take no value, so they have no row in the limits table. */
const sql: Linter.Config = {
  files: ["compiler", "packages", "conformance"].flatMap((tree) => SOURCES.map((pattern) => `${tree}/${pattern}`)),
  ignores: TESTS,
  languageOptions: { parser: tseslint.parser },
  plugins: { arch },
  rules: { "arch/value-in-sql": "error", "arch/sql-outside": "error", "arch/made-sql": "error", "arch/dynamic-sql": "error" },
};

/** The failing configuration of the lint of the v3 tree: the rows of the limits table whose effect is `fail`, the rules about SQL, and the carried files that it does not read (the files of the carry list that equal their source). */
export const failing = [
  { ignores: carriedFiles(root).map(literal) },
  ...blocksOf(lintLimits, "fail", "error").map((block) => ({ ...block, languageOptions: { parser: tseslint.parser }, plugins: { "@typescript-eslint": tseslint.plugin } })),
  sql,
];

/** The configuration of the second run, which never fails: the rows of the limits table whose effect is `caution`. */
export const cautions = blocksOf(lintLimits, "caution", "warn").map((block) => ({ ...block, languageOptions: { parser: tseslint.parser } }));
