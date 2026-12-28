import path from "node:path";
import type { Architecture } from "../../shared/src/schemas.ts";
import { collect } from "./collect/collect.ts";
import type { Made } from "./collect/collect.ts";
import type { Sys } from "./collect/sys.ts";
import { findingsOf, reasonOf, report } from "./commands.ts";
import type { FindingCommand as AnyCommand } from "./commands.ts";
import type { Finding } from "./finding.ts";
import { loadFacts } from "./load-facts.ts";
import type { Io } from "./main.ts";
import { reviewRecordWaiting } from "./review-input.ts";
import { securityPaths } from "./security-paths.ts";

/** The judging commands that `judge` runs. `unit-form` is not one of them yet. */
type FindingCommand = Exclude<AnyCommand, "unit-form">;

/** What one gate came to: no finding, a finding, could not run, or was not asked for. */
export type Step = "green" | "red" | "could-not-run" | "not-run";
/** What `collect` came to: it failed, wrote the facts only, or wrote the facts and the scope. */
export type Collected = "failed" | "facts" | "facts-and-scope";

export interface Outcomes {
  readonly collect: Collected;
  readonly steps: Readonly<Record<FindingCommand, Step>>;
}

interface Verdict {
  readonly line: string;
  readonly code: 0 | 1 | 2;
}

const COULD_NOT_RUN: Verdict = { line: "gate judge: could not run", code: 2 };
const NO_SCOPE: Verdict = { line: "gate judge: could not run (no scope although review-record is green)", code: 2 };

/** The last line and the exit code of a run: the worst of all, never covered by a green gate (brief S0-2b4a, 4.6). The first matching row decides. */
export const verdictOf = ({ collect: collected, steps }: Outcomes): Verdict => {
  const all = Object.values(steps);
  if (collected === "failed" || all.includes("could-not-run")) return COULD_NOT_RUN;
  if (collected === "facts" && steps["review-record"] === "green") return NO_SCOPE;
  return all.includes("red") ? { line: "gate judge: red", code: 1 } : { line: "gate judge: green", code: 0 };
};

const FAILED: Outcomes = { collect: "failed", steps: { "review-record": "not-run", basis: "not-run", freeze: "not-run", "pr-scope": "not-run", "brief-scope": "not-run", "brief-form": "not-run", carry: "not-run" } };

/** Where a run reads from and whether it is a run for a draft pull request: the facts file, and `draft`. */
interface RunInput {
  readonly facts: string;
  readonly draft: boolean;
}

/** What one gate came to, and how many of its findings the run held back as a wait. */
interface Ran {
  readonly step: Step;
  readonly held: number;
}

const REVIEWER_B = "reviewer-b";
/** The findings of a draft pull request that wait for a round of reviewer-b that is not there yet (ST-116): the record gate's findings about reviewer-b of the rules that the record names, and the reviewer lines of the scope that follow from the missing full round. */
const heldOf = (command: FindingCommand, found: readonly Finding[], input: RunInput, io: Io): readonly Finding[] => {
  if (!input.draft || found.length === 0 || (command !== "review-record" && command !== "pr-scope")) return [];
  const waiting = reviewRecordWaiting(input.facts, io);
  return found.filter((f) => (command === "review-record" ? f.path === REVIEWER_B && waiting.rules.includes(f.rule) : f.rule === "reviewers" && waiting.lines));
};

/** One gate through the function of its command; any failure is the line of the command that could not run. */
const gate = (command: FindingCommand, file: string, io: Io, run: RunInput): Ran => {
  try {
    const found = findingsOf(command, file, io);
    const waits = heldOf(command, found, run, io);
    for (const f of waits) io.out(`waiting ${f.rule} ${f.path}: ${f.message}`);
    if (waits.length > 0 && waits.length === found.length) {
      io.out(`gate ${command}: waiting (${waits.length} finding(s))`);
      return { step: "green", held: waits.length };
    }
    return { step: report(command, found.filter((f) => !waits.includes(f)), io) === 0 ? "green" : "red", held: waits.length };
  } catch (error) {
    io.out(`gate ${command}: could not run (${reasonOf(error)})`);
    return { step: "could-not-run", held: 0 };
  }
};

/** A gate that needs the scope file; there is none when the head has no well-formed record. */
const scoped = (command: FindingCommand, file: string | undefined, io: Io, run: RunInput): Ran => {
  if (file !== undefined) return gate(command, file, io, run);
  io.out(`gate ${command}: not run (no scope)`);
  return { step: "not-run", held: 0 };
};

/** The standard output may be closed: a line that cannot be written changes nothing, and the next one is still tried. */
const quiet = (io: Io): Io => ({
  read: (file, strictUtf8) => io.read(file, strictUtf8),
  out: (line) => {
    try {
      io.out(line);
    } catch {
      // the verdict is in the exit code
    }
  },
});

const collected = (file: string, io: Io, sys: Sys, architecture: () => Architecture): Made | undefined => {
  try {
    return collect(file, io, sys, architecture);
  } catch (error) {
    io.out(`gate collect: could not run (${reasonOf(error)})`);
    return undefined;
  }
};

/** The gates on the files that `collect` wrote, in the order of the brief; each runs whatever the others answered. `held` is how many findings the run of a draft held back. */
const gates = (made: Made, io: Io): Outcomes & { readonly held: number } => {
  const file = (name: string): string => path.join(made.dir, name);
  const scope = made.scope ? file("scope.json") : undefined;
  const run: RunInput = { facts: file("facts.json"), draft: made.draft === true };
  const ran = {
    "review-record": gate("review-record", run.facts, io, run),
    basis: gate("basis", run.facts, io, run),
    freeze: scoped("freeze", scope, io, run),
    "pr-scope": scoped("pr-scope", scope, io, run),
    "brief-scope": scoped("brief-scope", scope, io, run),
    "brief-form": scoped("brief-form", scope, io, run),
    carry: scoped("carry", scope, io, run),
  };
  const all = Object.values(ran);
  return {
    collect: made.scope ? "facts-and-scope" : "facts",
    steps: {
      "review-record": ran["review-record"].step,
      basis: ran.basis.step,
      freeze: ran.freeze.step,
      "pr-scope": ran["pr-scope"].step,
      "brief-scope": ran["brief-scope"].step,
      "brief-form": ran["brief-form"].step,
      carry: ran.carry.step,
    },
    held: all.reduce((n, { held }) => n + held, 0),
  };
};

/** Names each path of the diff that makes the pull request strict, with the reasons. These lines change no verdict; only a table that cannot be read does. Answers whether it could be read. */
const nameSecurityPaths = (made: Made, io: Io): boolean => {
  try {
    const paths = securityPaths(io, loadFacts(path.join(made.dir, "facts.json"), io).netDiff);
    for (const [name, reasons] of paths) io.out(`security-path: ${name}: ${reasons.join("; ")}`);
    return true;
  } catch (error) {
    io.out(`gate security-paths: could not run (${reasonOf(error)})`);
    return false;
  }
};

/**
 * `gate judge <request.json>`: `collect`, then the gates on what it wrote, in one process (brief S0-2b4a, 4.6).
 * Nothing runs after a failed `collect`; the scope gates need the scope. The security paths of the diff are named after the gates.
 */
export const judge = (file: string, io: Io, sys: Sys, architecture: () => Architecture): number => {
  const say = quiet(io);
  const made = collected(file, say, sys, architecture);
  const ran = made === undefined ? { ...FAILED, held: 0 } : gates(made, say);
  const verdict = made === undefined || nameSecurityPaths(made, say) ? verdictOf(ran) : COULD_NOT_RUN;
  if (verdict.code === 0 && ran.held > 0) say.out(`gate judge: waiting for the reviewer-b rounds of a draft pull request (${ran.held} finding(s) held back; this green is not a pass to merge)`);
  say.out(verdict.line);
  return verdict.code;
};
