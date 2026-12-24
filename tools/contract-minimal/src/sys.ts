/** One changed path of a PR, as `git diff --name-status` says (a rename is a deletion and an addition). */
export interface Change {
  readonly status: string;
  readonly path: string;
}

/** What `tsc -b` did in the base tree: its exit status (null when a signal ended it) and everything it printed. */
export interface Build {
  readonly status: number | null;
  readonly output: string;
}

/**
 * Everything `contract-minimal` does outside the process: the files of the head checkout, git, and the build of the base tree. Each call reports what
 * happened and decides nothing; one that cannot be done throws.
 */
export interface Sys {
  /** The text of `architecture.json` in the commit `commit`. */
  architecture(commit: string): string;
  /** The raw output of `git diff --no-renames --name-status -z <base> <head>`. */
  diff(base: string, head: string): string;
  /** Builds the tree of `base` in a directory of its own, with the head's version of the `applied` paths (the head's deletions too), by `tsc -b`; the head checkout is left as it is. The `node_modules` of the head checkout are linked into the tree. */
  build(base: string, head: string, applied: readonly Change[]): Build;
}
