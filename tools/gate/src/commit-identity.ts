import { gitReader } from "./git-read/reader.ts";
import { required } from "./collect/read.ts";
import { objectFactsOf } from "./collect/commit-object.ts";
import type { Sys } from "./collect/sys.ts";
import { guarded, report } from "./commands.ts";
import { finding } from "./finding.ts";
import { headIdentity } from "./local-pass/check.ts";
import type { Io } from "./main.ts";
import { identityMessage } from "./review-record.ts";

/**
 * `gate commit-identity <commit>` (brief ST-41, 4.2): the rule `commit-identity` for one commit, by the `bindings.yaml` of that commit. It calls the
 * functions that the check before a push calls; no judgment is written here a second time. Exit 0 green, 1 finding, 2 could not run.
 */
export const commitIdentity = (commit: string, sys: Sys, io: Io, git = gitReader(sys)): number =>
  guarded(io, () => {
    const parents = required(git.commitParents(commit));
    const facts = objectFactsOf(sys, commit, parents, git);
    const message = identityMessage({ sha: commit, parents, paths: [], record: null, ...facts, keys: [...facts.keys] }, headIdentity(git, commit));
    return report("commit-identity", message === undefined ? [] : [finding("commit-identity", commit.slice(0, 8), message)], io);
  });
