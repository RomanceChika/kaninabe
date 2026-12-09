import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { GIT_OUTPUT_LIMIT, realSys } from "../collect/sys.ts";
import type { Sys } from "../collect/sys.ts";
import { MARKER, REPOSITORY, run } from "../collect/__tests__/repo.ts";
import type { Files, Repo } from "../collect/__tests__/repo.ts";
import type { Io } from "../main.ts";
import { nodeIo } from "../node-io.ts";

// Support of the tests of `gate judge` (brief S0-2b4a, 4.6): a repository with a PR that every gate calls green, and its variants.
export const UNIT = "ST-99";
export const RECORD = `records/${UNIT}.json`;
export const BRIEF = `docs/handoffs/${UNIT}.md`;
const BRIEF_TEXT = `a brief ${MARKER}\n`;
const BRIEF_SHA = createHash("sha256").update(BRIEF_TEXT).digest("hex");
const link = (n: number): string => `https://github.com/${REPOSITORY}/pull/7#issuecomment-${n}`;
const recordText = (rounds: readonly object[], over: object = {}): string => `${JSON.stringify({ record: 1, id: UNIT, unit: UNIT, kind: "stopper", rounds, ...over }, null, 1)}\n`;
const briefRounds = (): object[] => [
  { scope: "brief", role: "reviewer-a", verdict: "clear", brief: BRIEF_SHA },
  { scope: "brief", role: "reviewer-b", verdict: "clear", brief: BRIEF_SHA },
];

export interface Variant {
  /** A round of the final record commit that is left out. */
  readonly without?: "full-a" | "intent";
  /** Files of the basis commit besides its own. */
  readonly basis?: Files;
  /** The implementation commit comes before the basis commit. */
  readonly early?: boolean;
}

/** A PR of a basis commit, a record commit, an implementation commit and the final record commit. Returns the base and the head. */
export const pr = (repo: Repo, variant: Variant = {}): [string, string] => {
  const base = repo.commit({ "base.txt": "b\n" });
  const source = { "tools/gate/src/a.ts": `export const a = "${MARKER}";\n` };
  if (variant.early === true) repo.commit(source);
  const first = repo.commit({ [BRIEF]: BRIEF_TEXT, "tools/gate/src/__tests__/a.test.ts": `// ${MARKER}\n`, [RECORD]: recordText(briefRounds()), ...variant.basis });
  repo.commit({ [RECORD]: recordText([...briefRounds(), { scope: "basis", role: "reviewer-a", verdict: "clear", commit: first }]) });
  const implemented = variant.early === true ? first : repo.commit(source);
  const full = (role: "reviewer-a" | "reviewer-b", answer?: string): object => ({ scope: "full", role, verdict: "clear", commit: implemented, ...(answer === undefined ? {} : { answer }) });
  const rounds = [
    ...briefRounds(),
    { scope: "basis", role: "reviewer-a", verdict: "clear", commit: first },
    ...(variant.without === "full-a" ? [] : [full("reviewer-a")]),
    full("reviewer-b", link(11)),
    ...(variant.without === "intent" ? [] : [{ scope: "intent", role: "reviewer-b", verdict: "clear", commit: implemented, answer: link(12) }]),
  ];
  return [base, repo.commit({ [RECORD]: recordText(rounds) })];
};

/** The tables of the base that the gates read from the root of the checkout; none is tracked, as in a checkout of the base. */
const TABLES: Readonly<Record<string, string>> = {
  "bindings.yaml": readRoot("bindings.yaml"),
  "basis-paths.tsv": readRoot("basis-paths.tsv"),
  "arch/v3/rider-paths.json": readRoot("arch/v3/rider-paths.json"),
  "arch/v3/interfaces.md": readRoot("arch/v3/interfaces.md"),
};

export const tables = (repo: Repo, over: Readonly<Record<string, string | null>> = {}): void => {
  appendFileSync(path.join(repo.gitDir, "info", "exclude"), "bindings.yaml\nbasis-paths.tsv\narch/\n");
  for (const [name, text] of Object.entries({ ...TABLES, ...over })) {
    const target = path.join(repo.dir, name);
    mkdirSync(path.dirname(target), { recursive: true });
    if (text !== null) writeFileSync(target, text);
  }
};

export interface Options {
  readonly req?: Record<string, unknown>;
  readonly sys?: (real: Sys) => Sys;
  readonly out?: (line: string) => void;
}
export interface Judged {
  readonly code: number;
  readonly out: string[];
  readonly dest: string;
}

/** `gate judge` through `main`, as the command line would run it, in the checkout of the repository. */
export const judged = (repo: Repo, base: string, head: string, options: Options = {}): Judged => {
  const dest = path.join(repo.outs, "out");
  writeFileSync(path.join(repo.dir, "request.json"), JSON.stringify({ base, head, repository: REPOSITORY, pr: 7, out: dest, ...options.req }));
  writeFileSync(path.join(repo.dir, "architecture.json"), readRoot("architecture.json"));
  const lines: string[] = [];
  const io: Io = { ...nodeIo(repo.dir), out: (line) => (options.out === undefined ? lines.push(line) : options.out(line)) };
  const real = realSys(repo.dir, GIT_OUTPUT_LIMIT, process.env.PATH ?? "");
  const code = run(["judge", "request.json"], io, options.sys === undefined ? real : options.sys(real));
  return { code, out: lines, dest };
};
