import path from "node:path";
import { guarded, report } from "../commands.ts";
import { topLevel } from "../collect/checkout.ts";
import { blobBytes, chainFactsOf, entryAt, versionOfEntry } from "../collect/facts.ts";
import { gitReader, type GitRead } from "../git-read/reader.ts";
import { required } from "../collect/read.ts";
import { UTF8 } from "../collect/git.ts";
import { history } from "../collect/history.ts";
import { REASONS } from "../collect/reasons.ts";
import { chainFactsSchema } from "../facts.ts";
import type { ChainFacts } from "../facts.ts";
import { finding } from "../finding.ts";
import type { Finding } from "../finding.ts";
import { stop } from "../load-facts.ts";
import type { Io } from "../main.ts";
import { identityOf } from "../identity.ts";
import type { Identity } from "../identity.ts";
import { parseBindings } from "../review-input.ts";
import { pushRoundRules } from "../push-rounds.ts";
import { BINDINGS, BINDINGS_REASONS, commitIdentityFindings, pushRules } from "../review-record.ts";
import { baseConfigPaths } from "./base-config.ts";
import { keyOfHead } from "./key.ts";
import type { Local } from "./local.ts";
import { readRecord } from "./local-record.ts";
import { LOCAL_REASONS } from "./reasons.ts";
import type { Row } from "./rows.ts";

const PUSH = "(push)";
const missing = (): Finding => finding("local-pass-missing", PUSH, "no local pass is recorded for this tree");
const stale = (): Finding => finding("local-pass-stale", PUSH, "the recorded local pass does not fit this head or the list of checks");

/** The chain facts checked against their schema (a failure here is a defect of collect). */
export const checkedChainFacts = (facts: unknown): ChainFacts => {
  const checked = chainFactsSchema.safeParse(facts);
  return checked.success ? checked.data : stop(REASONS.invalidOutput);
};

const MOST_BINDINGS = 256 * 1024;

/** The identity block of the `bindings.yaml` of the head commit (brief ST-33, 4.6); the reasons are those of the record gate about that file. */
export const headIdentity = (git: GitRead, head: string): Identity => {
  const entry = entryAt(git, head, BINDINGS);
  const version = entry === null ? null : versionOfEntry(git, entry, MOST_BINDINGS);
  if (version === null || typeof version !== "object") return stop(BINDINGS_REASONS.missing);
  const bytes = blobBytes(git, version.object);
  let text: string;
  try {
    text = UTF8.decode(bytes);
  } catch {
    return stop(BINDINGS_REASONS.missing);
  }
  const identity = identityOf(parseBindings(text));
  return identity === "absent" || identity === "malformed" ? stop(BINDINGS_REASONS.identity) : identity;
};

/** Step 0: the hook's own readings name this checkout, a git directory and a work tree (real paths). */
const oneCheckout = (local: Local, gitDir: string, workTree: string, git: GitRead): void => {
  const [top, realGitDir] = topLevel(local.sys, git);
  if (local.sys.realDir(path.resolve(gitDir)) !== realGitDir) stop(LOCAL_REASONS.otherGitDir);
  if (local.sys.realDir(path.resolve(workTree)) !== top) stop(LOCAL_REASONS.otherWorkTree);
};

/**
 * `gate local-pass check <head> <git dir> <work tree>` (ST-26, 4.7): refuses a head with no local record of its tree, a record that does not fit, a head
 * whose review record is not ready for a push (the rounds too: the order of the answers, the commits the rounds name, and `config`, ST-114), and commits that
 * the head's own `identity` block does not allow (ST-33). It stops when the head's `bindings.yaml` or the merge base's list of AI tool config is missing or not well formed. Exit 0 green, 1 findings, 2 could not run.
 */
export const check = (head: string, gitDir: string, workTree: string, rows: readonly Row[], local: Local, io: Io, git = gitReader(local)): number =>
  guarded(io, () => {
    const { sys } = local;
    oneCheckout(local, gitDir, workTree, git);
    if (!required(git.commitKind(head))) return stop(REASONS.notCommit);
    const record = readRecord(local, keyOfHead(git, head), git);
    if (record === undefined) return report("local-pass check", [missing()], io);
    if (!required(git.commitKind(record.mergeBase)) || !required(git.isAncestor(record.mergeBase, head))) {
      return report("local-pass check", [stale()], io);
    }
    const made = chainFactsOf(sys, { base: record.mergeBase, head }, history(sys, record.mergeBase, head, git), git);
    const facts = checkedChainFacts(made.facts);
    const listed = rows.map((row) => row.id);
    const same = record.checks.length === listed.length && record.checks.every((id, i) => id === listed[i]);
    const found = [...(same ? [] : [stale()]), ...pushRules(facts), ...pushRoundRules(facts, baseConfigPaths(git, record.mergeBase, facts.netDiff))];
    return report("local-pass check", [...found, ...commitIdentityFindings(facts, headIdentity(git, head))], io);
  });
