import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { GIT_OUTPUT_LIMIT, realSys } from "../collect/sys.ts";
import type { Sys } from "../collect/sys.ts";
import { IDENTITY, MARKER, RECORD, REPOSITORY, run } from "../collect/__tests__/repo.ts";
import type { Files, Repo, Who } from "../collect/__tests__/repo.ts";
import type { Io } from "../main.ts";
import { nodeIo } from "../node-io.ts";

// Support of the tests of `gate judge` (brief S0-2b4a, 4.6): a repository with a PR that every gate calls green, and its variants.
const UNIT = "ST-99";
export const BRIEF = `docs/handoffs/${UNIT}.md`;
export const withScope = (scope: string, kind = "stopper"): string => `# Brief ${UNIT}: ${MARKER}
Version 1.
Started: 2026-12-14T00:55Z
Kind: ${kind}

## 1. Goal
- Check the pull request.
## 2. Base
- dev: 0123456789abcdef0123456789abcdef01234567
- needs: none
## 3. Read
- none
${scope}

## 5. Commits

- Add tests before the implementation.
## 6. Procedure
- none
## 7. Facts
- command: \`git status\`
  expected: clean
  measured: clean
## 8. Done when
1. command: \`npm test\`
   expected: green
   fails when: a test fails
   when: before the push
## 9. Review points
- none
## 10. Left to the implementer
- none
## 11. Not in this unit
- none
## 12. Stops
- none
`;

export const briefText = (module = false): string => withScope([
  "## 4. Scope",
  "",
  module ? "- may change: `compiler/base/src/`" : "- may change: `tools/gate/src/**`, `README.md`",
  `- must not change: \`${MARKER}/**\`, \`tools/gate/src/__tests__/outside.test.ts\``,
  "- named:",
  "",
  "| path | change | why named |",
  "|---|---|---|",
  ...(module ? [] : [`| ${BRIEF} | add | ${MARKER} |`]),
  `| ${RECORD} | add | ${MARKER} |`,
].join("\n"), module ? "module" : "stopper");
/** The brief, the plan and the list of the parents of the unit, in the form of `unit-form/`. */
export const BRIEF_FILE = `plan/briefs/${UNIT}.yaml`;
export const PLAN_FILE = `plan/plans/${UNIT}.yaml`;
export const unitBrief = (kind = "stopper", touches: readonly string[] = kind === "module" ? ["compiler/base/src/"] : ["README.md", "tools/gate/src/"]): string => `brief: 1
id: ${UNIT}
parent: 1
kind: ${kind}
goal:
  - The pull request is judged
scope:
  touches:
${touches.map((entry) => `    - ${entry}\n`).join("")}  not_ours: []
stops: []
`;
export const unitPlan = (root = "tools/gate/src", more: readonly string[] = []): string => `plan: 1
brief: ${UNIT}
design_changes: []
content_at:
${[`${root}/__tests__/a.test.ts`, `${root}/a.ts`, ...more].map((entry) => `  - ${entry}\n`).join("")}done_when:
  - check: v3:test
questions: []
`;
const link = (n: number): string => `https://github.com/${REPOSITORY}/pull/7#issuecomment-${n}`;
/** The header of a record: a stopper PR with a unit and a brief, or a module PR of the module `base` with a unit whose brief is in the base commit. */
const STOPPER = { unit: UNIT, kind: "stopper" };
const MODULE = { unit: UNIT, kind: "module", place: "base" };
const recordText = (rounds: readonly object[], header: object): string => `${JSON.stringify({ record: 1, id: UNIT, ...header, rounds }, null, 1)}\n`;

interface Variant {
  readonly brief?: string;
  readonly plan?: string;
  readonly cast?: string;
  /** A round of the final record commit that is left out: one `full` or the `intent` round, or both rounds of reviewer-b that a draft pull request has not asked for yet. */
  readonly without?: "full-a" | "intent" | "full-b" | "reviewer-b";
  /** The `full` or the `intent` round of reviewer-b is on the reviewed point, with findings. */
  readonly findingsB?: "full" | "intent";
  /**
   * The `full` and the `intent` rounds of reviewer-b are on an earlier point (clear, or with findings), or name a commit that the chain does not have (a re-stack made them history).
   * `point-then-earlier`: findings on the reviewed point, then a clear round on an earlier point (the last round is not on the point, a round on the point is there).
   * `point-clear-then-earlier`: clear rounds on the reviewed point, then clear rounds on an earlier point (a round on the point is there, so nothing waits; the last round is not clear on the point, so it is red).
   */
  readonly roundsB?: "earlier" | "earlier-findings" | "unknown" | "point-then-earlier" | "point-clear-then-earlier";
  /** The record names this kind (a frozen-security-fix needs its reviewer lines from the scope and from the freeze). */
  readonly kind?: string;
  /** The round of this scope is left out. */
  readonly unread?: "brief" | "plan";
  /** The final record commit does not keep the first round of the commit before it. */
  readonly rewrite?: true;
  /** Paths that a test adds by itself, for the plan to name. */
  readonly adds?: readonly string[];
  /** Files of the basis commit besides its own. */
  readonly basis?: Files;
  /** The implementation commit comes before the basis commit. */
  readonly early?: boolean;
  /** A module PR of the module `base`, whose brief is in the base commit: the PR has no path outside the module, and no reviewer line is asked of it. */
  readonly module?: true;
  /** A sample PR of the place `labs`. */
  readonly sample?: true;
  /** The identity that the implementation commit is made under (the git environment of the repository when it is left out). */
  readonly who?: Who;
}

/** One clear round of the full scope of a reviewer, with the link of the answer when it has one. */
const fullRound = (role: "reviewer-a" | "reviewer-b", implemented: string, answer?: string, verdict: Answer = "clear"): object => ({
  scope: "full", role, ...verdictFields(verdict), commit: implemented, ...(answer === undefined ? {} : { answer }),
});
type Answer = "clear" | "findings";
const verdictFields = (verdict: Answer): object => (verdict === "findings" ? { verdict: "findings", causes: { "test-gap": 1 } } : { verdict: "clear" });

/** Whether the variant has reviewer-b answer the round of the scope with findings. */
const findingsOf = (variant: Variant, scope: "full" | "intent"): Answer => (variant.findingsB === scope ? "findings" : "clear");

const intentRound = (commit: string, n: number, verdict: Answer): object => ({ scope: "intent", role: "reviewer-b", ...verdictFields(verdict), commit, answer: link(n) });

/** The point that the rounds of reviewer-b stand on, and their answers, as the variant has them. */
const roundsAt = (variant: Variant, implemented: string, earlier: string): { at: string; full: Answer; intent: Answer } => {
  const at = variant.roundsB === undefined ? implemented : variant.roundsB === "unknown" ? "9".repeat(40) : earlier;
  const findings = variant.roundsB === "earlier-findings";
  return { at, full: findings ? "findings" : findingsOf(variant, "full"), intent: findings ? "findings" : findingsOf(variant, "intent") };
};

/** The rounds that follow the basis round: the full rounds of both reviewers and the intent round, less the one that the variant leaves out. */
const finalRounds = (variant: Variant, implemented: string, earlier: string): object[] => {
  if (variant.roundsB === "point-then-earlier") {
    return [fullRound("reviewer-a", implemented), fullRound("reviewer-b", implemented, link(11), "findings"), intentRound(implemented, 12, "findings"), fullRound("reviewer-b", earlier, link(13)), intentRound(earlier, 14, "clear")];
  }
  if (variant.roundsB === "point-clear-then-earlier") {
    return [fullRound("reviewer-a", implemented), fullRound("reviewer-b", implemented, link(11)), intentRound(implemented, 12, "clear"), fullRound("reviewer-b", earlier, link(13)), intentRound(earlier, 14, "clear")];
  }
  const { at, full, intent } = roundsAt(variant, implemented, earlier);
  return [
    ...(variant.without === "full-a" ? [] : [fullRound("reviewer-a", implemented)]),
    ...(variant.without === "full-b" || variant.without === "reviewer-b" ? [] : [fullRound("reviewer-b", at, link(11), full)]),
    ...(variant.without === "intent" || variant.without === "reviewer-b" ? [] : [intentRound(at, 12, intent)]),
  ];
};

/** The clear rounds of both reviewers on one paper. */
export const both = (scope: "brief" | "plan", digests: object): object[] => [{ scope, role: "reviewer-a", verdict: "clear", ...digests }, { scope, role: "reviewer-b", verdict: "clear", ...digests, answer: link(scope === "brief" ? 3 : 4) }];
/** The rounds of the record on the brief and on the plan, less the one that the variant leaves out. */
const paperRounds = (variant: Variant, brief: string, plan: string): object[] => [
  ...(variant.unread === "brief" ? [] : both("brief", { brief })),
  ...(variant.unread === "plan" ? [] : both("plan", { brief, plan })),
];
const digestOf = (text: string): string => createHash("sha256").update(text).digest("hex");

/** The kind that the variant names over the header's own, if it names one. */
const kindOf = (variant: Variant): object => ({ ...(variant.kind === undefined ? {} : { kind: variant.kind }), ...(variant.sample === true ? { place: "labs" } : {}) });

/** The folder of the source files of the variant. */
const rootOf = ({ module, sample }: Variant): string => (module === true ? "compiler/base/src" : sample === true ? "labs/a" : "tools/gate/src");

/** The brief and the plan of the variant, as files; the plan names what the basis commit adds. */
const papersOf = (variant: Variant, root: string): Record<string, string> => ({
  [BRIEF_FILE]: variant.brief ?? unitBrief(variant.module === true ? "module" : variant.kind),
  [PLAN_FILE]: variant.plan ?? unitPlan(root, variant.adds),
});

/** A PR of a basis commit, a record commit, an implementation commit and the final record commit. Returns the base and the head. */
export const pr = (repo: Repo, variant: Variant = {}): [string, string] => {
  const module = variant.module === true;
  const root = rootOf(variant);
  const papers = papersOf(variant, root);
  const briefRounds = paperRounds(variant, digestOf(String(papers[BRIEF_FILE])), digestOf(String(papers[PLAN_FILE])));
  const base = repo.commit({ "base.txt": "b\n", "README.md": "r\n", [`${root}/base.ts`]: "export const b = 1;\n", ...(module ? papers : {}) });
  const header = { ...(module ? MODULE : STOPPER), ...kindOf(variant), cast: variant.cast };
  const source = { [`${root}/a.ts`]: `export const a = "${MARKER}";\n` };
  if (variant.early === true) repo.commit(source);
  const first = repo.commit({ ...(module ? {} : papers), [`${root}/__tests__/a.test.ts`]: `// ${MARKER}\n`, [RECORD]: recordText(briefRounds, header), ...variant.basis });
  repo.commit({ [RECORD]: recordText([...briefRounds, { scope: "basis", role: "reviewer-a", verdict: "clear", commit: first }], header) });
  const implemented = variant.early === true ? first : repo.commit(source, undefined, variant.who);
  const rounds = [...briefRounds, { scope: "basis", role: "reviewer-a", verdict: "clear", commit: first }, ...finalRounds(variant, implemented, first)];
  return [base, repo.commit({ [RECORD]: recordText(variant.rewrite === true ? rounds.slice(1) : rounds, header) })];
};

/** The real file's text with its `identity` block's four strings replaced by the identity of the test repositories (their git environment). */
const withTestIdentity = (text: string): string =>
  text.replace(/^(  (?:author|committer)_(name|email): ")[^"]*"$/gm, (_all, head: string, kind: string) => `${head}${kind === "name" ? IDENTITY.name : IDENTITY.email}"`);

/** The tables of the base that the gates read from the root of the checkout; none is tracked, as in a checkout of the base. */
const TABLES: Readonly<Record<string, string>> = {
  "bindings.yaml": withTestIdentity(readRoot("bindings.yaml")),
  "tools/gate/ai-tool-config.tsv": readRoot("tools/gate/ai-tool-config.tsv"),
  "tools/gate/security-paths.tsv": "security-fixture/**\ta path that no other test changes\n",
  "basis-paths.tsv": readRoot("basis-paths.tsv"),
  "arch/v3/rider-paths.json": readRoot("arch/v3/rider-paths.json"),
  "arch/v3/interfaces.md": readRoot("arch/v3/interfaces.md"),
  "plan/pbis.yaml": "pbis:\n  - issue: 1\n    title: The gate\n", "arch/v3/work-units.json": "{}",
};

export const tables = (repo: Repo, over: Readonly<Record<string, string | Buffer | null>> = {}): void => {
  appendFileSync(path.join(repo.gitDir, "info", "exclude"), "bindings.yaml\nbasis-paths.tsv\ntools/gate/ai-tool-config.tsv\ntools/gate/security-paths.tsv\narch/\nplan/pbis.yaml\n");
  for (const [name, text] of Object.entries({ ...TABLES, ...over })) {
    const target = path.join(repo.dir, name);
    mkdirSync(path.dirname(target), { recursive: true });
    if (text !== null) writeFileSync(target, text);
  }
};

interface Options {
  readonly req?: Record<string, unknown>;
  readonly sys?: (real: Sys) => Sys;
  readonly out?: (line: string) => void;
}
interface Judged {
  readonly code: number;
  readonly out: string[];
  readonly dest: string;
}

/** The request file and the table of the base in the root of the checkout; returns where the output is asked for. */
export const writeRequest = (repo: Repo, base: string, head: string, req: Record<string, unknown> = {}): string => {
  const dest = path.join(repo.outs, "out");
  writeFileSync(path.join(repo.dir, "request.json"), JSON.stringify({ base, head, repository: REPOSITORY, pr: 7, out: dest, ...req }));
  writeFileSync(path.join(repo.dir, "architecture.json"), readRoot("architecture.json"));
  return dest;
};

/** `gate judge` through `main`, as the command line would run it, in the checkout of the repository. */
export const judged = (repo: Repo, base: string, head: string, options: Options = {}): Judged => {
  const dest = writeRequest(repo, base, head, options.req);
  const lines: string[] = [];
  const io: Io = { ...nodeIo(repo.dir), out: (line) => (options.out === undefined ? lines.push(line) : options.out(line)) };
  const real = realSys(repo.dir, GIT_OUTPUT_LIMIT, process.env.PATH ?? "");
  const code = run(["judge", "request.json"], io, options.sys === undefined ? real : options.sys(real));
  return { code, out: lines, dest };
};
