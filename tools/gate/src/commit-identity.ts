import { gitOk } from "./collect/git.ts";
import { REASONS } from "./collect/reasons.ts";
import { objectFactsOf } from "./collect/commit-object.ts";
import type { Sys } from "./collect/sys.ts";
import { guarded, report } from "./commands.ts";
import { finding } from "./finding.ts";
import { stop } from "./load-facts.ts";
import { headIdentity } from "./local-pass/check.ts";
import type { Io } from "./main.ts";
import { identityMessage } from "./review-record.ts";

const FULL = /^[0-9a-f]{40}$/;

/** The parents of `commit`: `rev-list --parents --max-count=1` prints one line that ends with a line feed, the commit first and then its parents, one space apart. */
const parentsOf = (sys: Sys, commit: string): string[] => {
  const text = gitOk(sys, ["rev-list", "--parents", "--max-count=1", commit]).toString("utf8");
  const ids = text.endsWith("\n") ? text.slice(0, -1).split(" ") : [];
  return ids[0] === commit && ids.every((id) => FULL.test(id)) ? ids.slice(1) : stop(REASONS.gitRead);
};

/**
 * `gate commit-identity <commit>` (brief ST-41, 4.2): the rule `commit-identity` for one commit, by the `bindings.yaml` of that commit. It calls the
 * functions that the check before a push calls; no judgment is written here a second time. Exit 0 green, 1 finding, 2 could not run.
 */
export const commitIdentity = (commit: string, sys: Sys, io: Io): number =>
  guarded(io, () => {
    const parents = parentsOf(sys, commit);
    const facts = objectFactsOf(sys, commit, parents);
    const message = identityMessage({ sha: commit, parents, paths: [], record: null, ...facts, keys: [...facts.keys] }, headIdentity(sys, commit));
    return report("commit-identity", message === undefined ? [] : [finding("commit-identity", commit.slice(0, 8), message)], io);
  });
