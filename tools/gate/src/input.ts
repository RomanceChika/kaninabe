import { z } from "zod";

export const KINDS = ["module", "contract", "stopper", "gate-hotfix", "frozen-security-fix", "carry", "sample", "docs", "wiring", "legacy-removal"] as const;
export const castSchema = z.string().regex(/^[a-z0-9]+$/);
const count = z.number().int().nonnegative();
const mode = z.string().regex(/^[0-7]{6}$/);
const object = z.string().regex(/^[0-9a-f]{40}$/);

/** What git says of one file of a carry PR: `mode` and `object` are the head's (all zero when the file is deleted). Data about the candidate, never code. */
const carryChange = z.strictObject({ path: z.string().min(1), status: z.enum(["A", "M", "D", "T"]), mode, object });
/** One file of a listed source tree, as the base commit holds it. */
const carrySource = z.strictObject({ path: z.string().min(1), mode, object });

/** The facts of a PR that the base-side gates read (brief S0-2a, 4.1). The caller measures them; the gate never reads candidate code. */
export const scopeInputSchema = z.strictObject({
  kind: z.enum(KINDS),
  cast: castSchema.optional(),
  place: z.string().min(1).optional(),
  unit: z.string().min(1).optional(),
  paths: z.array(z.string().min(1)),
  briefScope: z.strictObject({
    text: z.string(),
    changes: z.array(z.strictObject({ path: z.string().min(1), status: z.enum(["A", "M", "D", "T"]) })),
  }).optional(),
  /** Only a carry PR has it: the diff of the head against the merge base, the files of the listed source trees at the base, and the files of the listed destination trees that the base already has (`occupied`). */
  carry: z.strictObject({ changes: z.array(carryChange), sources: z.array(carrySource), occupied: z.array(z.string().min(1)) }).optional(),
  bookSections: z.array(z.number().int()),
  changedLines: count,
  reviewerLines: count,
  sizeClass: z.enum(["normal", "documents", "data", "carry"]).default("normal"),
  released: z.array(z.string().min(1)).default([]),
});

export type ScopeInput = z.infer<typeof scopeInputSchema>;
export type Kind = ScopeInput["kind"];
