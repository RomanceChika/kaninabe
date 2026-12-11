import { UTF8, fieldsOf } from "../collect/git.ts";
import { REASONS } from "../collect/reasons.ts";
import { stop } from "../load-facts.ts";
import type { Hook } from "./hook.ts";

/** The bytes of one git call that ended with status 0; any other end (not started, over the limit, a status, a signal) stops the command. */
export const gitBytes = (hook: Hook, args: readonly string[]): Buffer => {
  const out = hook.git(args);
  return out.kind === "done" && out.status === 0 ? out.stdout : stop(REASONS.gitRead);
};

/** The fields of a `-z` listing as text; a listing that does not end with a NUL, or a field that is not UTF-8, stops the command. */
export const textFields = (bytes: Buffer): string[] =>
  fieldsOf(bytes).map((field) => {
    try {
      return UTF8.decode(field);
    } catch {
      return stop(REASONS.gitRead);
    }
  });

/** Step 1: the staged paths against `HEAD`, deletions included, in the order git lists them. */
export const stagedPaths = (hook: Hook): string[] => textFields(gitBytes(hook, ["diff", "--cached", "--name-only", "-z", "--no-renames", "HEAD", "--"]));

const MOST_NAMED = 20;

/**
 * Step 3: the paths of the work tree that differ from what is staged (the second status character is not a space: a change that is not
 * staged, an untracked file that git does not ignore), each as the path after the two status characters and the space, in the order of the listing.
 */
export const notAsStaged = (hook: Hook): string[] =>
  textFields(gitBytes(hook, ["--no-optional-locks", "status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames"]))
    .filter((field) => field[1] !== " ")
    .map((field) => field.slice(3));

/** The lines that step 3 prints for the offending paths: the first 20 by name, then the count. */
export const unstagedLines = (offending: readonly string[]): string[] => [
  ...offending.slice(0, MOST_NAMED).map((path) => `not as staged: ${path}`),
  `gate pre-commit: red (the work tree is not what is staged: ${offending.length} path(s); stage or stash them, then commit again)`,
];
