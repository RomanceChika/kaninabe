import { spawnSync } from "node:child_process";
import { closeSync, mkdirSync, openSync } from "node:fs";
import path from "node:path";
import { GIT_OUTPUT_LIMIT, gitOutcome } from "../collect/sys.ts";
import type { GitOutcome } from "../collect/sys.ts";
import type { Started } from "../local-pass/local.ts";

/** Everything `gate pre-commit` does outside the process, besides `Io`. It reports what happened and decides nothing. */
export interface Hook {
  /**
   * git, started in the root with the environment of the process as it is: the index that git names for this commit
   * (`GIT_INDEX_FILE`) is the one that is read. Standard error is dropped; the output limit is `GIT_OUTPUT_LIMIT`.
   */
  git(args: readonly string[]): GitOutcome;
  /**
   * Starts a row in the root and waits for it; its output goes to the log, created anew or, with `append`, added to
   * (the folder is made when missing). The environment is that of the process without every variable whose name
   * starts with `GIT_`, and with `CI=true`. Throws when the log cannot be opened.
   */
  start(argv: readonly string[], log: string, append: boolean): Started;
}

const withoutGit = (env: Readonly<Record<string, string | undefined>>): Record<string, string | undefined> =>
  Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith("GIT_")));

/** The real form for a root directory and an environment: the root is the working directory of every call. */
export const realHook = (root: string, env: Readonly<Record<string, string | undefined>>): Hook => ({
  git: (args) => gitOutcome(spawnSync("git", [...args], { cwd: root, env, maxBuffer: GIT_OUTPUT_LIMIT, stdio: ["ignore", "pipe", "ignore"] })),
  start: (argv, log, append) => {
    const file = path.resolve(root, log);
    mkdirSync(path.dirname(file), { recursive: true });
    const fd = openSync(file, append ? "a" : "w");
    try {
      const [program, ...rest] = argv as [string, ...string[]];
      const run = spawnSync(program, rest, { cwd: root, env: { ...withoutGit(env), CI: "true" }, stdio: ["ignore", fd, fd] });
      return run.error === undefined ? { kind: "done", status: run.status } : { kind: "not-started" };
    } finally {
      closeSync(fd);
    }
  },
});
