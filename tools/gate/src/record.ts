import { z } from "zod";
import { castSchema, KINDS } from "./input.ts";

/** The causes of a finding, in the order in which a finding is given its one cause. */
export const CAUSES = [
  "withdrawn", "external", "rule-changed", "rule-undecided", "design-error", "failure-path", "brief-gap", "process", "test-gap",
  "implementation-defect", "code-rule",
] as const;

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/);
/** A commit: 40 lowercase hex. */
export const sha = z.string().regex(/^[0-9a-f]{40}$/);
/** The sha256 of a text: 64 lowercase hex. */
export const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const LINK = "https://github\\.com/([A-Za-z0-9._-]+)/([A-Za-z0-9._-]+)/(pull|issues)/([1-9][0-9]*)#issuecomment-([1-9][0-9]*)";
const PULL = new RegExp(`^${LINK.replace("(pull|issues)", "pull")}$`);
const ANY = new RegExp(`^${LINK}$`);
// A string field a round does not have reads as "": no commit, brief text or link is ever empty, so it can never match one.
const optional = (field: z.ZodString) => field.default("");

const FIELDS = ["brief", "from", "commit", "since", "answer", "config"] as const;
type Field = (typeof FIELDS)[number];

/** Which fields each scope and role have: the required ones, and those that may be there. */
const SHAPES: Readonly<Record<string, { readonly need: readonly Field[]; readonly may: readonly Field[] }>> = {
  "brief/reviewer-a": { need: ["brief"], may: ["answer", "from"] },
  "brief/reviewer-b": { need: ["brief"], may: ["answer", "from"] },
  "question/implementer": { need: ["brief"], may: [] },
  "basis/reviewer-a": { need: ["commit"], may: [] },
  "diff/reviewer-a": { need: ["commit", "since"], may: [] },
  "full/reviewer-a": { need: ["commit"], may: ["config"] },
  "full/reviewer-b": { need: ["commit", "answer"], may: ["config"] },
  "intent/reviewer-b": { need: ["commit", "answer"], may: [] },
};

const roundShape = z.strictObject({
  scope: z.enum(["brief", "question", "basis", "diff", "full", "intent"]),
  role: z.enum(["implementer", "reviewer-a", "reviewer-b"]),
  verdict: z.enum(["clear", "findings"]),
  causes: z.partialRecord(z.enum(CAUSES), z.number().int().positive()).optional(),
  brief: optional(sha256),
  /** The version a revision that only rewords follows (brief ST-50): only a clear brief round has it. */
  from: optional(sha256),
  commit: optional(sha),
  since: optional(sha),
  config: z.array(z.string().min(1)).min(1).refine((paths) => new Set(paths).size === paths.length).optional(),
  answer: optional(z.string().regex(ANY)),
});
type Shaped = z.infer<typeof roundShape>;

/** Whether the fields of a round that are present are the fields that its scope and role need, and may have, and no other. */
const fieldsFit = (round: Shaped, shape: { readonly need: readonly Field[]; readonly may: readonly Field[] }): boolean => {
  const present = FIELDS.filter((field) => round[field] !== "" && round[field] !== undefined);
  return present.every((field) => shape.need.includes(field) || shape.may.includes(field)) && shape.need.every((field) => present.includes(field));
};

/** Whether the answer link, the causes and the `from` of a round are consistent with its scope and verdict. */
const answersFit = (round: Shaped): boolean => {
  const link = round.answer === "" || round.scope === "brief" || PULL.test(round.answer);
  const causes = round.causes === undefined ? round.verdict === "clear" : round.verdict === "findings" && Object.keys(round.causes).length > 0;
  const follows = round.from === "" || round.verdict === "clear";
  return link && causes && follows;
};

const fits = (round: Shaped): boolean => {
  const shape = SHAPES[`${round.scope}/${round.role}`];
  return shape !== undefined && fieldsFit(round, shape) && answersFit(round);
};

/** One round of review; a string field it does not have is the empty string. */
const roundSchema = roundShape.refine(fits);
export type Round = z.infer<typeof roundSchema>;

/** The record of one PR: what it declares about itself and every round of review (brief S0-2b1, 4.1). */
export const recordSchema = z.strictObject({
  record: z.literal(1),
  id,
  unit: id.optional(),
  kind: z.enum(KINDS),
  /** The cast the PR is made under (ST-32): absent means `default`, and the schema does not fill it in. */
  cast: castSchema.optional(),
  place: z.string().min(1).optional(),
  rounds: z.array(roundSchema),
});
export type RecordFile = z.infer<typeof recordSchema>;

/** The parts of an answer link; the schema has checked its form. */
export const answerParts = (link: string): { owner: string; name: string; number: string; id: bigint } => {
  const [owner, name, , number, comment] = link.replace("https://github.com/", "").split(/[/#]/);
  return { owner: String(owner), name: String(name), number: String(number), id: BigInt(String(comment).replace("issuecomment-", "")) };
};
