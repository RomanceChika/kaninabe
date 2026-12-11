import { readRoot } from "../../../../shared/src/__tests__/read-root.ts";
import type { GitOutcome } from "../../collect/sys.ts";
import type { Io } from "../../main.ts";
import type { Hook } from "../hook.ts";

export const STAGED = "diff --cached --name-only -z --no-renames HEAD --";
export const STATUS = "--no-optional-locks status --porcelain=v1 -z --untracked-files=all --no-renames";
export const RECORDS = "diff --cached --name-only -z --no-renames --diff-filter=d HEAD -- records/";
export const blob = (path: string): string => `cat-file blob :${path}`;
export const LOG = ".build/logs/pre-commit";
export const reasonLine = (reason: string): string => `gate: could not run (${reason})`;

/** A `-z` listing: every field ended by a NUL. */
export const listing = (...fields: readonly string[]): Buffer => Buffer.from(fields.map((field) => `${field}\0`).join(""));
export const done = (stdout: Buffer | string = Buffer.alloc(0), status: number | null = 0): GitOutcome => ({ kind: "done", status, stdout: Buffer.from(stdout) });

/** What a started row did: it ended with a status, or could not be started. */
export type Ending = { readonly kind: "done"; readonly status: number | null } | { readonly kind: "not-started" };
export interface Start {
  readonly argv: readonly string[];
  readonly log: string;
  readonly append: boolean;
}

/** A fake of the interface of the hook: git answers by its arguments (a call that is not scripted fails the test), rows end as scripted (green unless named). */
export interface Fake {
  readonly hook: Hook;
  readonly gitCalls: string[];
  readonly starts: Start[];
  /** The ids of the rows that were started, in order, each once (the log names the row). */
  ids(): string[];
}
export const fakeHook = (git: Record<string, GitOutcome>, endings: Record<string, Ending> = {}): Fake => {
  const gitCalls: string[] = [];
  const starts: Start[] = [];
  const idOf = (log: string): string => log.slice(LOG.length + 1, -".log".length);
  return {
    gitCalls,
    starts,
    ids: () => [...new Set(starts.map((s) => idOf(s.log)))],
    hook: {
      git: (args) => {
        const key = args.join(" ");
        gitCalls.push(key);
        const found = git[key];
        if (found === undefined) throw new Error(`git call that is not scripted: ${key}`);
        return found;
      },
      start: (argv, log, append) => {
        starts.push({ argv, log, append });
        return endings[idOf(log)] ?? { kind: "done", status: 0 };
      },
    },
  };
};

/** A fake `Io` over files; `reads` counts the calls of `read`. */
export const fakeIo = (files: Record<string, string> = {}): { readonly io: Io; readonly out: string[]; readonly reads: string[] } => {
  const out: string[] = [];
  const reads: string[] = [];
  return {
    out,
    reads,
    io: {
      read: (path) => {
        reads.push(path);
        return files[path];
      },
      out: (line) => void out.push(line),
    },
  };
};

/** The real `basis-paths.tsv` of the repository. */
export const BASIS = readRoot("basis-paths.tsv");

/** The answers of the three listings of a commit of the given staged paths, with a work tree that is as staged and no record. */
export const clean = (...staged: string[]): Record<string, GitOutcome> => ({ [STAGED]: done(listing(...staged)), [STATUS]: done() });
