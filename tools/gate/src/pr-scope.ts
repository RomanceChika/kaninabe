import { classify, moduleNameOf, pathTableOf } from "../../shared/src/path-class.ts";
import type { Architecture } from "../../shared/src/schemas.ts";
import { PR, finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import type { ScopeInput } from "./input.ts";
import { judgeOf } from "./judges.ts";
import type { Context, Judge } from "./judges.ts";
import { admittedByRider, riderGlobs } from "./riders.ts";
import type { RiderPaths } from "./riders.ts";
import { securityFixFindings } from "./security-fix.ts";

/** Every rule id `gate pr-scope` can answer with. Each has a red and a silent case in the tests. */
export const scopeRuleIds = [
  "outside-scope", "stopper-path", "registry-path", "outside-contract", "book-section", "class-not-allowed", "not-gate-path",
  "fix-scope", "security-fix-test", "reviewers", "kind-not-built", "unreleased", "size",
] as const;

const SIZE_LIMIT = 1800;
const TWO_REVIEWERS = ["stopper", "gate-hotfix", "frozen-security-fix"];

const unreleased = (path: string, input: ScopeInput, context: Context): Finding[] => {
  const name = moduleNameOf(path, context.table);
  const cls = classify(path, context.table).class;
  const held = name !== undefined && context.architecture.gate.release[name] === "3.1" && !input.released.includes(name);
  return held && (cls === "src" || cls === "test") ? [finding("unreleased", path, `${name} is a 3.1 module and is not released`)] : [];
};

/** The findings of one path, and whether a rider had to admit it (a rider path outside the PR's own scope needs two reviewers). */
const judgePath = (path: string, input: ScopeInput, judge: Judge, context: Context, globs: readonly string[]): { found: Finding[]; rider: boolean } => {
  const own = judge(path, context);
  // A rider widens the ordinary scope of the kind and nothing else: the registry stays a wiring PR's, and the release rule still holds.
  const lifted = own.length > 0 && admittedByRider(globs, path) && own.every((f) => f.rule !== "registry-path");
  const remaining = lifted ? [] : own;
  return { found: remaining.length > 0 ? remaining : unreleased(path, input, context), rider: lifted };
};

const wholePr = (input: ScopeInput, riderUsed: boolean): Finding[] => {
  const needed = TWO_REVIEWERS.includes(input.kind) || riderUsed ? 2 : 0;
  return [
    ...(input.kind === "frozen-security-fix" ? securityFixFindings(input) : input.reviewerLines < needed ? [finding("reviewers", PR, `${input.kind} needs ${needed} reviewer lines`)] : []),
    ...(input.sizeClass === "normal" && input.changedLines > SIZE_LIMIT ? [finding("size", PR, `${input.changedLines} changed lines is above ${SIZE_LIMIT}`)] : []),
  ];
};

/**
 * `gate pr-scope`: the paths of a PR against the kind it declares (brief S0-2a, 4.3). Pure: it reads the table, the book
 * headings, the rider paths and the input, never candidate code. A place that is not in the table stops the gate (it throws).
 */
export const prScope = (input: ScopeInput, architecture: Architecture, headings: ReadonlyMap<number, string>, riderPaths: RiderPaths): Finding[] => {
  const globs = riderGlobs(input, architecture, riderPaths);
  const judge = judgeOf(input.kind, input.place, architecture);
  if (judge === undefined) return [finding("kind-not-built", PR, `the scope rule of kind ${input.kind} is not built yet`), ...wholePr(input, false)];
  const context: Context = { architecture, table: pathTableOf(architecture), bookSections: input.bookSections, headings };
  const judged = input.paths.map((p) => judgePath(p, input, judge, context, globs));
  return [...judged.flatMap((j) => j.found), ...wholePr(input, judged.some((j) => j.rider))];
};
