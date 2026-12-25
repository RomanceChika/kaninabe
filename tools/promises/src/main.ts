import { matchCommand, usageLines } from "../../shared/src/commands.ts";
import type { Handlers } from "../../shared/src/commands.ts";
import { commands } from "./commands.table.ts";
import { verdictText } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { noteFindings } from "./notes.ts";
import { playbookFindings } from "./playbooks.ts";
import { promiseFindings } from "./promises.ts";

/** What `main` does to the outside world. `read` throws when a file cannot be read. `files` gives the files under a folder (paths from it) and throws when the folder cannot be listed. `has` says whether a path of the tree (from its root) is a file or a folder of it. */
export interface Io {
  read(path: string): string;
  files(dir: string): string[];
  has(tree: string, relative: string): boolean;
  out(text: string): void;
  err(text: string): void;
}

const handlers = (io: Io): Handlers<typeof commands, Finding[]> => ({
  "": (words) => promiseFindings(io, words),
  playbooks: ([bindings = "", dir = ""]) => playbookFindings(io, bindings, dir),
  notes: ([tree = ""]) => noteFindings(io, tree),
});

/** Runs the check that the arguments name and returns the exit code (0 green, 1 findings, 2 no verdict). */
export const main = (argv: readonly string[], io: Io): number => {
  const matched = matchCommand(commands, argv);
  if (matched === undefined) {
    io.out(`${usageLines("promises", commands).join("\n")}\n`);
    return 2;
  }
  try {
    const findings = handlers(io)[matched.row.name](matched.rest);
    io.out(verdictText(findings));
    return findings.length === 0 ? 0 : 1;
  } catch (error) {
    io.err(`promises: ${String(error)}\n`); // an unreadable file, a malformed input: no verdict
    return 2;
  }
};
