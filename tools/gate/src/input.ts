import { z } from "zod";

export const KINDS = ["module", "contract", "stopper", "gate-hotfix", "frozen-security-fix", "carry", "sample", "docs", "wiring", "legacy-removal"] as const;
const count = z.number().int().nonnegative();

/** The facts of a PR that the base-side gates read (brief S0-2a, 4.1). The caller measures them; the gate never reads candidate code. */
export const scopeInputSchema = z.strictObject({
  kind: z.enum(KINDS),
  place: z.string().min(1).optional(),
  unit: z.string().min(1).optional(),
  paths: z.array(z.string().min(1)),
  bookSections: z.array(z.number().int()),
  changedLines: count,
  reviewerLines: count,
  sizeClass: z.enum(["normal", "documents", "data", "carry"]).default("normal"),
  released: z.array(z.string().min(1)).default([]),
});

export type ScopeInput = z.infer<typeof scopeInputSchema>;
export type Kind = ScopeInput["kind"];
