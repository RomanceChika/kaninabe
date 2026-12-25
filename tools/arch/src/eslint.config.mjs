import path from "node:path";
import { fileURLToPath } from "node:url";
import tseslint from "typescript-eslint";
import { lintLimits } from "../../lint-limits.table.ts";
import { carriedFiles } from "./lint/carried.ts";
import { blocksOf } from "./lint/rules.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

/** A path as a glob that names only itself: every character that is not a plain one is escaped. */
const literal = (file) => file.replace(/[^A-Za-z0-9_/.-]/g, "\\$&");

/** The failing configuration of the lint of the v3 tree: the rows of the limits table whose effect is `fail`, and the carried files that it does not read (the files of the carry list that equal their source). */
export default [
  { ignores: carriedFiles(root).map(literal) },
  ...blocksOf(lintLimits, "fail", "error").map((block) => ({ ...block, languageOptions: { parser: tseslint.parser }, plugins: { "@typescript-eslint": tseslint.plugin } })),
];
