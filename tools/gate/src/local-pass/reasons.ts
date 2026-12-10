/** Every reason for which `gate local-pass` could not run, beyond those of the collecting units (ST-26, 4.7) and the reasons of the head's `bindings.yaml` (ST-33, 4.6): fixed texts that hold nothing of the input. */
export const LOCAL_REASONS = {
  noHead: "the checkout has no commit",
  submodule: "the tree holds a submodule",
  unclean: "the work tree holds changes, files that are not committed, or files hidden by an ignore rule that is not committed",
  changed: "the run changed the work tree",
  gitDir: "the git directory cannot be read or written",
  otherGitDir: "the push names another git directory than this work tree's",
  otherWorkTree: "the push names another work tree than this one",
  logWrite: "the log of a row cannot be written",
  running: "another run holds the lock of this work tree",
} as const;
