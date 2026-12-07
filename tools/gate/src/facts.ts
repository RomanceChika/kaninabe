import { z } from "zod";

const sha = z.string().regex(/^[0-9a-f]{40}$/);
const inRecords = z.string().startsWith("records/");

/** The plain data about a PR's commits that the record gates read (brief S0-2b1, 4.2). A later unit makes it from git. */
export const factsSchema = z
  .strictObject({
    base: sha,
    head: sha,
    mergeBase: sha,
    repository: z.string().regex(/^[^/\s]+\/[^/\s]+$/),
    pr: z.number().int().positive(),
    recordPath: inRecords.optional(),
    records: z.array(z.strictObject({ path: inRecords, status: z.enum(["added", "modified", "deleted"]) })),
    commits: z
      .array(z.strictObject({ sha, parents: z.array(sha).min(1), paths: z.array(z.string().min(1)), record: z.string().nullable() }))
      .min(1),
    brief: z.strictObject({ sha256: z.string().regex(/^[0-9a-f]{64}$/) }).nullable(),
  })
  .refine((facts) => facts.recordPath !== undefined || facts.commits.every((commit) => commit.record === null));
export type Facts = z.infer<typeof factsSchema>;

/** The commits are a chain from the merge base to the head: each one's first parent is the one before it, all shas differ. */
export const isChain = (facts: Facts): boolean => {
  const shas = facts.commits.map((commit) => commit.sha);
  const firstParents = facts.commits.map((commit) => commit.parents[0]);
  return (
    firstParents.every((parent, i) => parent === (i === 0 ? facts.mergeBase : shas[i - 1])) &&
    shas.at(-1) === facts.head &&
    new Set([...shas, facts.mergeBase]).size === shas.length + 1
  );
};
