import { z } from "zod";
import { sha, sha256 } from "./record.ts";

const inRecords = z.string().startsWith("records/");

const within256Bytes = (value: string): boolean => Buffer.byteLength(value, "utf8") <= 256;
const person = z.strictObject({ name: z.string().refine(within256Bytes), email: z.string().refine(within256Bytes) });
const rising = (keys: readonly string[]): boolean => keys.every((key, i) => i === 0 || String(keys[i - 1]) < key);

/** One commit of the chain; an `other` commit holds the empty string four times and no key (brief ST-33, 4.4). */
const commitSchema = z
  .strictObject({
    sha,
    parents: z.array(sha).min(1),
    paths: z.array(z.string().min(1)),
    record: z.string().nullable(),
    form: z.enum(["plain", "other"]),
    author: person,
    committer: person,
    keys: z.array(z.string().regex(/^[a-z][a-z0-9-]{0,63}$/)).max(200).refine(rising),
  })
  .refine((commit) => commit.form === "plain" || ([commit.author.name, commit.author.email, commit.committer.name, commit.committer.email].every((v) => v === "") && commit.keys.length === 0));

/** Today's rule of the facts: a commit holds a record text only when the PR has a record path. */
const hasRecordPath = (facts: { readonly recordPath?: string | undefined; readonly commits: readonly { readonly record: string | null }[] }): boolean =>
  facts.recordPath !== undefined || facts.commits.every((commit) => commit.record === null);

/** The plain data about the commits of a PR that the record gates read (brief S0-2b1, 4.2), without who the PR is (ST-26, 4.6). */
export const chainFactsSchema = z
  .strictObject({
    base: sha,
    head: sha,
    mergeBase: sha,
    recordPath: inRecords.optional(),
    records: z.array(z.strictObject({ path: inRecords, status: z.enum(["added", "modified", "deleted"]) })),
    netDiff: z.array(z.strictObject({ path: z.string().min(1), mode: z.string().regex(/^[0-7]{6}$/) })),
    commits: z.array(commitSchema).min(1),
    brief: z.strictObject({ sha256, parent: z.string().exactOptional() }).nullable(),
    plan: z.strictObject({ sha256 }).nullable(),
    /** For each version of the brief and the plan in the commits, the places that rounds point at and that hold something in it. */
    pointed: z.array(z.strictObject({ sha256, at: z.array(z.string()) })).default([]),
  })
  .refine(hasRecordPath);
export type ChainFacts = z.infer<typeof chainFactsSchema>;

const chain = chainFactsSchema.shape;

/** The chain facts and the identity of the PR (brief S0-2b1, 4.2). A later unit makes it from git. One object with the keys in today's order: the file `gate collect` writes follows it. */
export const factsSchema = z
  .strictObject({
    base: chain.base,
    head: chain.head,
    mergeBase: chain.mergeBase,
    repository: z.string().regex(/^[^/\s]+\/[^/\s]+$/),
    pr: z.number().int().positive(),
    recordPath: chain.recordPath,
    records: chain.records,
    commits: chain.commits,
    netDiff: chain.netDiff,
    brief: chain.brief,
    plan: chain.plan,
    pointed: chain.pointed,
  })
  .refine(hasRecordPath);
export type Facts = z.infer<typeof factsSchema>;

/** The commits are a chain from the merge base to the head: each one's first parent is the one before it, all shas differ. */
export const isChain = (facts: ChainFacts): boolean => {
  const shas = facts.commits.map((commit) => commit.sha);
  const firstParents = facts.commits.map((commit) => commit.parents[0]);
  return (
    firstParents.every((parent, i) => parent === (i === 0 ? facts.mergeBase : shas[i - 1])) &&
    shas.at(-1) === facts.head &&
    new Set([...shas, facts.mergeBase]).size === shas.length + 1
  );
};
