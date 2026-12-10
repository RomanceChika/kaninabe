import type { ChainFacts } from "./facts.ts";
import { recordSchema } from "./record.ts";
import type { RecordFile, Round } from "./record.ts";

/** What a commit holds of the record: a well-formed version, a malformed one, or none. */
type Version = RecordFile | "malformed" | null;

/** The record over the commits of one PR (brief S0-2b1, 4.3). */
export interface Chain {
  readonly facts: ChainFacts;
  readonly versions: readonly Version[];
  /** Each commit with its version. */
  readonly entries: readonly { readonly sha: string; readonly version: Version }[];
  /** Per commit: it changes the record only, and does not set or change the header. */
  readonly recordOnly: readonly boolean[];
}

const versionOf = (text: string | null): Version => {
  if (text === null) return null;
  try {
    const parsed = recordSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : "malformed";
  } catch {
    return "malformed";
  }
};

const sameHeader = (a: RecordFile, b: RecordFile): boolean =>
  a.record === b.record && a.id === b.id && a.unit === b.unit && a.kind === b.kind && a.place === b.place && a.cast === b.cast;

const lastWellFormed = (versions: readonly Version[], before: number): RecordFile | undefined =>
  versions.slice(0, before).reverse().find((v): v is RecordFile => v !== null && v !== "malformed");

const setsHeader = (versions: readonly Version[], index: number): boolean => {
  const own = versions[index];
  if (own === null || own === undefined || own === "malformed") return false;
  const previous = lastWellFormed(versions, index);
  return previous === undefined || !sameHeader(previous, own);
};

export const chainOf = (facts: ChainFacts): Chain => {
  const entries = facts.commits.map((commit) => ({ sha: commit.sha, version: versionOf(commit.record) }));
  const versions = entries.map((entry) => entry.version);
  const recordOnly = facts.commits.map(
    (commit, i) =>
      facts.recordPath !== undefined &&
      commit.paths.length > 0 &&
      commit.paths.every((path) => path === facts.recordPath) &&
      !setsHeader(versions, i),
  );
  return { facts, versions, entries, recordOnly };
};

const indexOf = (chain: Chain, sha: string): number => chain.facts.commits.findIndex((commit) => commit.sha === sha);

/** The reviewed point of a commit of the PR: the newest commit at or before it that is not record-only. */
export const pointOf = (chain: Chain, sha: string): string | undefined => {
  const at = indexOf(chain, sha);
  const point = chain.recordOnly.slice(0, at + 1).lastIndexOf(false);
  return at < 0 || point < 0 ? undefined : chain.facts.commits[point]?.sha;
};

export const headPoint = (chain: Chain): string | undefined => pointOf(chain, chain.facts.head);

/** A round is valid when what it names exists now; otherwise it is history. */
export const isValid = (chain: Chain, round: Round): boolean =>
  round.scope === "brief" || round.scope === "question" ? chain.facts.brief?.sha256 === round.brief : indexOf(chain, round.commit) >= 0;

/** A round stands on the reviewed point of the PR. */
export const stands = (chain: Chain, round: Round): boolean => {
  const point = pointOf(chain, round.commit);
  return point !== undefined && point === headPoint(chain);
};

/** The range of a `diff` round: `since` is the merge base or a commit of the PR before `commit`. */
export const rangeLegal = (chain: Chain, round: Round): boolean => {
  const since = indexOf(chain, round.since);
  return round.since === chain.facts.mergeBase || (since >= 0 && since < indexOf(chain, round.commit));
};
