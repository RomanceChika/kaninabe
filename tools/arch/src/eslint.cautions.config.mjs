import tseslint from "typescript-eslint";
import { lintLimits } from "../../lint-limits.table.ts";
import { blocksOf } from "./lint/rules.ts";

/** The configuration of the second run of the lint of the v3 tree, which never fails: the rows of the limits table whose effect is `caution`. */
export default blocksOf(lintLimits, "caution", "warn").map((block) => ({ ...block, languageOptions: { parser: tseslint.parser } }));
