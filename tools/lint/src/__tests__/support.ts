import tseslint from "typescript-eslint";
import { Linter } from "eslint";
import plugin from "../index.ts";

export type RuleName = "file-name" | "file-class" | "no-history-comment" | "doc-path-exists" | "value-in-sql" | "sql-outside" | "made-sql" | "dynamic-sql" | "import-only";

/** The messages that one rule of the plugin gives for one source text that is read under `file`. */
export const lint = (rule: RuleName, code: string, file = "src/example.ts", options: readonly unknown[] = []): string[] => {
  const linter = new Linter({ configType: "flat" });
  const config: Linter.Config[] = [{ files: ["**/*.*"], linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" }, languageOptions: { parser: tseslint.parser }, plugins: { arch: plugin }, rules: { [`arch/${rule}`]: ["error", ...options] } }];
  const found = linter.verify(code, config, { filename: file });
  // A text that does not parse gives no message of a rule, so it would pass as silent.
  const broken = found.find((message) => message.fatal);
  if (broken) throw new Error(broken.message);
  return found.filter((message) => message.ruleId === `arch/${rule}`).map((message) => message.message);
};

export const SILENT: string[] = [];
export const names = (messages: readonly string[], text: string): boolean => messages.length > 0 && messages.some((message) => message.includes(text));
