import { finding } from "../finding.ts";
import type { Finding } from "../finding.ts";
import type { Kind } from "../input.ts";
import type { JobResult, PolicyJob, Policy, ResultsInput, WorkflowBlobs } from "./input.ts";

/** Every rule id `gate results` can answer with. Each has a red and a silent case in the tests. */
export const resultRuleIds = ["job-missing", "job-other-workflow", "job-skipped", "job-neutral", "job-not-success", "head-mismatch", "base-mismatch", "workflow-changed"] as const;

const PULL_REQUEST = "pull_request";

const needs = (job: PolicyJob, kind: Kind): boolean => job.kinds === "all" || job.kinds.includes(kind);

const at = (job: PolicyJob): string => `${job.workflow}#${job.job}`;

/** The blobs of each workflow file that a needed job names; the input must hold them, once (two entries of one path that differ cannot be judged). */
const blobsOf = (workflows: readonly WorkflowBlobs[], needed: readonly PolicyJob[]): Map<string, WorkflowBlobs> => {
  const seen = new Map<string, WorkflowBlobs>();
  for (const entry of workflows) {
    const before = seen.get(entry.path);
    if (before !== undefined && (before.baseBlob !== entry.baseBlob || before.headBlob !== entry.headBlob)) throw new Error(`${entry.path} has two entries with different blobs`);
    seen.set(entry.path, entry);
  }
  for (const job of needed) if (!seen.has(job.workflow)) throw new Error(`${job.workflow} has no blobs in the input`);
  return seen;
};

const workflowFindings = (needed: readonly PolicyJob[], blobs: ReadonlyMap<string, WorkflowBlobs>): Finding[] =>
  [...new Set(needed.map((job) => job.workflow))].flatMap((path) => {
    const entry = blobs.get(path);
    return entry !== undefined && entry.baseBlob !== entry.headBlob
      ? [finding("workflow-changed", path, `${path} at the head is not the file of the base; the results of its jobs are not those of the workflow that the base names`)]
      : [];
  });

/** The results that count for one job: the newest run's last attempt, among the pull_request results of the job in its workflow. */
const countedOf = (job: PolicyJob, results: readonly JobResult[]): JobResult[] => {
  const mine = results.filter((r) => r.event === PULL_REQUEST && r.workflow === job.workflow && r.job === job.job);
  const run = Math.max(...mine.map((r) => r.runId));
  const ofRun = mine.filter((r) => r.runId === run);
  const attempt = Math.max(...ofRun.map((r) => r.attempt));
  return ofRun.filter((r) => r.attempt === attempt);
};

const RULE_OF: ReadonlyMap<string, string> = new Map([
  ["skipped", "job-skipped"],
  ["neutral", "job-neutral"],
]);

/** What is wrong with the counted results of one job: the conclusion (the smallest one that is not a success, so that the order of the list does not decide), the head and the base. */
const differences = (job: PolicyJob, counted: readonly JobResult[], input: ResultsInput): Finding[] => {
  const where = at(job);
  const bad = counted.map((r) => r.conclusion).filter((c) => c !== "success").sort()[0];
  return [
    ...(bad === undefined ? [] : [finding(RULE_OF.get(bad) ?? "job-not-success", where, `${where} ended as ${bad}, not as a success`)]),
    ...(counted.some((r) => r.head !== input.head) ? [finding("head-mismatch", where, `${where} is a result of another head than ${input.head}`)] : []),
    ...(counted.some((r) => r.base !== input.base) ? [finding("base-mismatch", where, `${where} is a result of another base than ${input.base}`)] : []),
  ];
};

const jobFindings = (job: PolicyJob, input: ResultsInput): Finding[] => {
  const counted = countedOf(job, input.results);
  if (counted.length > 0) return differences(job, counted, input);
  const elsewhere = input.results.some((r) => r.event === PULL_REQUEST && r.job === job.job);
  return elsewhere
    ? [finding("job-other-workflow", at(job), `${at(job)} has no result; a job of that name is only in another workflow file`)]
    : [finding("job-missing", at(job), `${at(job)} has no pull_request result`)];
};

/**
 * `gate results`: the jobs that the policy of the base names for the kind must each be a success of the pull_request event, of this base and this head, from
 * a workflow file that the head leaves as the base has it. Pure: the policy is the one of the base checkout; the input is data about the PR. A job that the
 * policy does not name is not looked at. An input that cannot be judged (blobs missing or in conflict) throws.
 */
export const resultFindings = (input: ResultsInput, kind: Kind, policy: Policy): Finding[] => {
  const needed = policy.jobs.filter((job) => needs(job, kind));
  const blobs = blobsOf(input.workflows, needed);
  return [...workflowFindings(needed, blobs), ...needed.flatMap((job) => jobFindings(job, input))];
};
