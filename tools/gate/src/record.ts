import { z } from "zod";
import { castSchema, KINDS } from "./input.ts";
import { zeroWords } from "./ready.table.ts";
import { isKeyPath } from "./unit-form/schema.ts";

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

const FIELDS = ["brief", "plan", "commit", "since", "answer", "config"] as const;
type Field = (typeof FIELDS)[number];

/** Which fields each scope and role have: the required ones, and those that may be there. */
const SHAPES: Readonly<Record<string, { readonly need: readonly Field[]; readonly may: readonly Field[] }>> = {
  "brief/reviewer-a": { need: ["brief"], may: ["answer"] },
  "brief/reviewer-b": { need: ["brief"], may: ["answer"] },
  "plan/reviewer-a": { need: ["brief", "plan"], may: ["answer"] },
  "plan/reviewer-b": { need: ["brief", "plan"], may: ["answer"] },
  "basis/reviewer-a": { need: ["commit"], may: [] },
  "diff/reviewer-a": { need: ["commit", "since"], may: [] },
  "full/reviewer-a": { need: ["commit"], may: ["config"] },
  "full/reviewer-b": { need: ["commit", "answer"], may: ["config"] },
  "intent/reviewer-b": { need: ["commit", "answer"], may: [] },
};

const CONFIG_PATH = /^[A-Za-z0-9._/@()[\]-]{1,160}$/;

const roundShape = z.strictObject({
  scope: z.enum(["brief", "plan", "basis", "diff", "full", "intent"]),
  role: z.enum(["reviewer-a", "reviewer-b"]),
  verdict: z.enum(["clear", "findings"]),
  causes: z.partialRecord(z.enum(CAUSES), z.number().int().positive()).optional(),
  brief: optional(sha256),
  plan: optional(sha256),
  /** Where each finding of a brief or a plan round points: a place that the schema of the file has. `gate review-record` asks for it. */
  at: z.array(z.string()).min(1).optional(),
  commit: optional(sha),
  since: optional(sha),
  config: z.array(z.string().regex(CONFIG_PATH)).min(1).refine((paths) => new Set(paths).size === paths.length).optional(),
  answer: optional(z.string().regex(ANY)),
  /** The comment that rules that the rounds of this role and stage go on; `round-ruling.ts` says when a round needs it. */
  ruling: optional(z.string().regex(ANY)),
});
type Shaped = z.infer<typeof roundShape>;

/** Whether the fields of a round that are present are the fields that its scope and role need, and may have, and no other. */
const fieldsFit = (round: Shaped, shape: { readonly need: readonly Field[]; readonly may: readonly Field[] }): boolean => {
  const present = FIELDS.filter((field) => round[field] !== "" && round[field] !== undefined);
  return present.every((field) => shape.need.includes(field) || shape.may.includes(field)) && shape.need.every((field) => present.includes(field));
};

/** Only a round of a brief or a plan with findings says where they point: each place is one of the schema, none is named twice or lies in another, and the one cause is a gap of the paper. */
const pointsFit = ({ scope, verdict, at, causes = {} }: Shaped): boolean =>
  at === undefined || ((scope === "brief" || scope === "plan") && verdict === "findings" && at.every((path, i) => isKeyPath(scope, path) && !at.some((other, j) => i !== j && `${other}[`.startsWith(`${path}[`))) && Object.keys(causes).every((cause) => cause === "brief-gap"));

/** Whether the answer link and the causes of a round are consistent with its scope and verdict. */
const answersFit = (round: Shaped): boolean => {
  const link = round.answer === "" || round.scope === "brief" || round.scope === "plan" || PULL.test(round.answer);
  const causes = round.causes === undefined ? round.verdict === "clear" : round.verdict === "findings" && Object.keys(round.causes).length > 0;
  return link && causes && pointsFit(round);
};

const fits = (round: Shaped): boolean => {
  const shape = SHAPES[`${round.scope}/${round.role}`];
  return shape !== undefined && fieldsFit(round, shape) && answersFit(round);
};

/** One round of review; a string field it does not have is the empty string. */
const roundSchema = roundShape.refine(fits);
export type Round = z.infer<typeof roundSchema>;

const count = z.number().int().nonnegative();
/** What the maker of a PR checked on one commit (ST-260). `evidence` is the sha256 of the file that shows it; `none` says why nothing was found, and only then. */
const readySchema = z.union([
  z
    .strictObject({ item: z.enum(["same-words", "inputs", "mutants"]), commit: sha, found: count, judged: count, left: count, evidence: sha256, minutes: count, none: z.enum(zeroWords).optional() })
    .refine((entry) => (entry.found === 0) === (entry.none !== undefined), { path: ["none"], message: "the reason is there when nothing was found, and only then" }),
  z.strictObject({ item: z.literal("read"), commit: sha, findings: count, kept: count, minutes: count }),
]);
export type Ready = z.infer<typeof readySchema>;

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
  /** What the maker checked before asking for the rounds; `ready.ts` says when a round needs it. */
  ready: z.array(readySchema).optional(),
}).refine((record) => record.place === undefined || record.kind === "module" || record.kind === "contract" || record.kind === "sample", { path: ["place"], message: "only a module, a contract or a sample has a place" });
export type RecordFile = z.infer<typeof recordSchema>;

/** Whether the text of a record is what its value is written as, so that nothing stands in it that a reader of the value does not see (a key that is written twice). */
export const isWrittenForm = (text: string, json: unknown): boolean => !text.includes('"__proto__"') && [0, 1, 2].some((indent) => text.replace(/\n$/, "") === JSON.stringify(json, null, indent));

/** The record that a text is, or undefined. */
export const readRecord = (text: string): RecordFile | undefined => {
  try {
    const json: unknown = JSON.parse(text);
    const parsed = recordSchema.safeParse(json);
    return parsed.success && isWrittenForm(text, json) ? parsed.data : undefined;
  } catch {
    return undefined;
  }
};

/** The parts of an answer link; the schema has checked its form. */
export const answerParts = (link: string): { owner: string; name: string; number: string; id: bigint } => {
  const [owner, name, , number, comment] = link.replace("https://github.com/", "").split(/[/#]/);
  return { owner: String(owner), name: String(name), number: String(number), id: BigInt(String(comment).replace("issuecomment-", "")) };
};
