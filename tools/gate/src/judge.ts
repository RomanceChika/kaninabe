import path from "node:path";
import type { Architecture } from "../../shared/src/schemas.ts";
import { collect } from "./collect/collect.ts";
import type { Made } from "./collect/collect.ts";
import type { Sys } from "./collect/sys.ts";
import { findingsOf, reasonOf, report } from "./commands.ts";
import type { FindingCommand } from "./commands.ts";
import type { Io } from "./main.ts";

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

/** One gate through the function of its command; any failure is the line of the command that could not run. */
const gate = (command: FindingCommand, file: string, io: Io): Step => {
  try {
    return report(command, findingsOf(command, file, io), io) === 0 ? "green" : "red";
  } catch (error) {
    io.out(`gate ${command}: could not run (${reasonOf(error)})`);
    return "could-not-run";
  }
};

/** A gate that needs the scope file; there is none when the head has no well-formed record. */
const scoped = (command: FindingCommand, file: string | undefined, io: Io): Step => {
  if (file !== undefined) return gate(command, file, io);
  io.out(`gate ${command}: not run (no scope)`);
  return "not-run";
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

/** The gates on the files that `collect` wrote, in the order of the brief; each runs whatever the others answered. */
const gates = (made: Made, io: Io): Outcomes => {
  const file = (name: string): string => path.join(made.dir, name);
  const scope = made.scope ? file("scope.json") : undefined;
  return {
    collect: made.scope ? "facts-and-scope" : "facts",
    steps: {
      "review-record": gate("review-record", file("facts.json"), io),
      basis: gate("basis", file("facts.json"), io),
      freeze: scoped("freeze", scope, io),
      "pr-scope": scoped("pr-scope", scope, io),
      "brief-scope": scoped("brief-scope", scope, io),
      "brief-form": scoped("brief-form", scope, io),
      carry: scoped("carry", scope, io),
    },
  };
};

/**
 * `gate judge <request.json>`: `collect`, then the gates on what it wrote, in one process (brief S0-2b4a, 4.6).
 * Nothing runs after a failed `collect`; the scope gates need the scope.
 */
export const judge = (file: string, io: Io, sys: Sys, architecture: () => Architecture): number => {
  const say = quiet(io);
  const made = collected(file, say, sys, architecture);
  const verdict = verdictOf(made === undefined ? FAILED : gates(made, say));
  say.out(verdict.line);
  return verdict.code;
};
