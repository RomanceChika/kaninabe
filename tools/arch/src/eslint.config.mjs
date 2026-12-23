import tseslint from "typescript-eslint";
import { lintLimits } from "../../lint-limits.table.ts";
import { blocksOf } from "./lint/rules.ts";

/** The failing configuration of the lint of the v3 tree: the rows of the limits table whose effect is `fail`. */
export default blocksOf(lintLimits, "fail", "error").map((block) => ({ ...block, languageOptions: { parser: tseslint.parser }, plugins: { "@typescript-eslint": tseslint.plugin } }));
