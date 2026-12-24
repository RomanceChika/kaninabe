import { z } from "zod";
import { KINDS } from "../input.ts";

const commit = z.string().regex(/^[0-9a-f]{40}$/);
const count = z.number().int().positive();

/** One result of one job of one run of one workflow file, as the caller measured it. Data about the PR, never code. */
const result = z.strictObject({
  workflow: z.string().min(1),
  job: z.string().min(1),
  event: z.string().min(1),
  conclusion: z.string().min(1),
  runId: count,
  attempt: count,
  base: commit,
  head: commit,
});

/** The git blob ids of one workflow file at the base and at the head of the PR (measured by the caller). */
const workflow = z.strictObject({ path: z.string().min(1), baseBlob: commit, headBlob: commit });

/** The input of `gate results`: the kind of the PR (the command stops when it is missing), the base and the head, and the results with the workflow blobs. It cannot carry a policy. */
export const resultsInputSchema = z.strictObject({
  kind: z.enum(KINDS).optional(),
  base: commit,
  head: commit,
  results: z.array(result),
  workflows: z.array(workflow),
});

export type ResultsInput = z.infer<typeof resultsInputSchema>;
export type JobResult = ResultsInput["results"][number];
export type WorkflowBlobs = ResultsInput["workflows"][number];

const job = z.strictObject({ workflow: z.string().min(1), job: z.string().min(1), kinds: z.union([z.literal("all"), z.array(z.enum(KINDS))]) });

/** The policy of the base checkout: the jobs whose results a PR of a kind needs. */
export const policySchema = z.strictObject({ jobs: z.array(job).min(1) });

export type Policy = z.infer<typeof policySchema>;
export type PolicyJob = Policy["jobs"][number];
