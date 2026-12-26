import type { LimitEffect, LimitRow, LimitRule } from "../../../lint-limits.table.ts";

type Entry = readonly [name: string, options: readonly unknown[]];
type Entries = readonly Entry[];
type Severity = "error" | "warn";
type Setting = [severity: Severity, ...options: unknown[]];
type Row = LimitRow & { readonly rule: LimitRule };

/** The files the lint of the v3 tree reads, and the ones among them that are tests. */
export const SOURCES = ["**/*.ts", "**/*.mts", "**/*.mjs"];
export const TESTS = SOURCES.map((pattern) => pattern.replace("**/", "**/__tests__/**/"));

const BOOLEAN = "TSBooleanKeyword";
const booleanSelectors = [`:function > Identifier[typeAnnotation.typeAnnotation.type='${BOOLEAN}']`, `:function > AssignmentPattern > Identifier[typeAnnotation.typeAnnotation.type='${BOOLEAN}']`];
const BOOLEAN_MESSAGE = "a parameter typed boolean: name the two cases instead (a literal union or a field of an options object)";
const codeLines = { skipBlankLines: true, skipComments: true };

/** How each row of the limits table becomes one ESLint rule: the name of the rule and its options, built from the value of the row. */
const entries: Readonly<Record<LimitRule, (value: number) => Entries>> = {
  complexity: (max) => [["complexity", [{ max, variant: "modified" }]]],
  "boolean-parameter": () => [["no-restricted-syntax", booleanSelectors.map((selector) => ({ selector, message: BOOLEAN_MESSAGE }))]],
  "type-assertion": () => [
    ["@typescript-eslint/consistent-type-assertions", [{ assertionStyle: "never" }]],
    ["@typescript-eslint/no-explicit-any", []],
    ["@typescript-eslint/no-non-null-assertion", []],
  ],
  "file-code-lines": (max) => [["max-lines", [{ max, ...codeLines }]]],
  "function-code-lines": (max) => [["max-lines-per-function", [{ max, ...codeLines }]]],
  depth: (max) => [["max-depth", [max]]],
  parameters: (max) => [["max-params", [max]]],
  "test-callback-depth": (max) => [["max-nested-callbacks", [max]]],
};

const rulesOf = (rows: readonly Row[], severity: Severity): Record<string, Setting> =>
  Object.fromEntries(rows.flatMap((row) => entries[row.rule](row.value)).map(([name, options]): [string, Setting] => [name, [severity, ...options]]));

/** The blocks of an ESLint configuration for the rows that have the given effect: one for every file read, one for the tests when a row is about tests. */
export const blocksOf = (rows: readonly Row[], effect: LimitEffect, severity: Severity): { files: string[]; rules: Record<string, Setting> }[] => {
  const mine = rows.filter((row) => row.effect === effect);
  const tests = mine.filter((row) => row.rule.startsWith("test-"));
  const all = { files: SOURCES, rules: rulesOf(mine.filter((row) => !tests.includes(row)), severity) };
  return tests.length === 0 ? [all] : [all, { files: TESTS, rules: rulesOf(tests, severity) }];
};
