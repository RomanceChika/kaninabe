/**
 * The limits of the lint of the v3 tree: one row per limit. The ESLint configurations of the tree take every value from
 * these rows and hold no number of their own. A value changes here, for every file at once, never per file.
 *
 * `effect` says what happens above the value: `fail` turns the failing run red, `caution` puts the place on the list of
 * the second run, which never fails, and `measure` is counted only. A row whose effect is `fail` names its ground: an
 * outside source or a measured distribution.
 */
export type LimitEffect = "fail" | "caution" | "measure";

export interface LimitRow {
  readonly rule: string;
  readonly value: number;
  readonly effect: LimitEffect;
  readonly ground: string;
}

export const lintLimits = [
  { rule: "complexity", value: 10, effect: "fail", ground: "NIST Special Publication 500-235: a limit of 10 for cyclomatic complexity (DECIDED (v3 design, R113)); a `switch` statement counts once (DECIDED (v3 design, R41))" },
  { rule: "boolean-parameter", value: 0, effect: "fail", ground: "DECIDED (v3 design, R28: no boolean parameters; R113: a boolean parameter still fails): a boolean argument hides the meaning of a call at the place of the call. Measured distribution (the v3 tree at dev c6112e8, 271 files, before the two places were rewritten): 2 of the 1,695 parameters that carry a type annotation are typed boolean, so the value 0 stops 2 places" },
  { rule: "type-assertion", value: 0, effect: "fail", ground: "DECIDED (v3 design, plan row (a) R81 and exit row 11): a copy that adds a cast (`as`, `any`, a non-null assertion) is red in lint. A type assertion tells the compiler what it cannot check, so a wrong one is found at run time, not at the check; the `as const` form and `satisfies` are not assertions of this kind. Measured distribution (the v3 tree at dev c6f6571, 310 files): 229 places in 68 files, 182 type assertions and 47 non-null assertions, no `any`; the value 0 stops all of them" },
  { rule: "file-name", value: 0, effect: "fail", ground: "DECIDED (v3 design, R28 and R112): a name in one form that says what the file holds, and none that ends in a number or in a word that only splits or gathers. Measured distribution (the v3 tree at dev 949c225, 584 files): 0 names in 0 files" },
  { rule: "file-class", value: 0, effect: "fail", ground: "DECIDED (v3 design, R112): a file of data rows holds imports, types and constants only, so that a row can be read without running it. Measured distribution (the v3 tree at dev 949c225, 584 files): 11 places in 3 files, all rewritten in the change that added this row" },
  { rule: "no-history-comment", value: 0, effect: "fail", ground: "DECIDED (v3 design, R41 and R89): history belongs to git, and a comment that silences a tool hides a red. Measured distribution (the v3 tree at dev 949c225, 584 files): 17 places in 9 files, all rewritten in the change that added this row" },
  { rule: "doc-path-exists", value: 0, effect: "fail", ground: "DECIDED (v3 design, R28): a path in a comment that leads nowhere is a wrong comment. Measured distribution (the v3 tree at dev 949c225, 584 files): 3 places in 2 files, all rewritten in the change that added this row" },
  { rule: "file-code-lines", value: 300, effect: "caution", ground: "DECIDED (v3 design, R112): the length of a file is a signal that responsibilities are mixed, not a limit" },
  { rule: "function-code-lines", value: 60, effect: "caution", ground: "DECIDED (v3 design, R113): a caution until the distribution of the first ten module pull requests is measured" },
  { rule: "depth", value: 3, effect: "caution", ground: "DECIDED (v3 design, R113): a caution until the distribution of the first ten module pull requests is measured" },
  { rule: "parameters", value: 3, effect: "caution", ground: "DECIDED (v3 design, R113): a caution until the distribution of the first ten module pull requests is measured" },
  { rule: "test-callback-depth", value: 4, effect: "caution", ground: "DECIDED (v3 design, R41): nested callbacks in tests have depth 4; a caution because the rows that still fail are listed in full (R113) and this one is not among them" },
] as const satisfies readonly LimitRow[];

export type LimitRule = (typeof lintLimits)[number]["rule"];
