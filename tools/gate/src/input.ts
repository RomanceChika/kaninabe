import { z } from "zod";

export const KINDS = ["module", "contract", "stopper", "gate-hotfix", "frozen-security-fix", "carry", "sample", "docs", "wiring", "legacy-removal"] as const;
const ACTOR = "[a-z0-9]+(?:-[a-z0-9]+)*";
/** A per-role naming (ST-107): the four roles in this order, once each, an actor after each `=`. One string, in a record and in a brief line alike. */
const NAMING = new RegExp(`^planner=(${ACTOR}),implementer=(${ACTOR}),reviewer-a=(${ACTOR}),reviewer-b=(${ACTOR})$`);
/** The four actors of a per-role naming in the order of the roles, or `undefined` when the value is not one. */
export const namingOf = (value: string): [string, string, string, string] | undefined => {
  const [, planner, implementer, reviewerA, reviewerB] = NAMING.exec(value) ?? [];
  return planner === undefined || implementer === undefined || reviewerA === undefined || reviewerB === undefined ? undefined : [planner, implementer, reviewerA, reviewerB];
};
/** The cast of a PR: the name of a cast of `bindings.yaml`, or a per-role naming of four actors. */
export const castSchema = z.string().refine((value) => /^[a-z0-9]+$/.test(value) || namingOf(value) !== undefined);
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
  /** The files that units write about themselves: every path of the diff with its status, the text of the brief and the plan of the unit and of the changed list of the parents, the numbers of the sections of the book of the head when the diff changes it, the sections of the book that the diff changes, the entries of the brief and the plan of the unit that name nothing (`missing`), and those that name a place that cannot be there (`misplaced`). */
  papers: z.strictObject({
    changes: z.array(z.strictObject({ path: z.string().min(1), status: z.enum(["A", "M", "D", "T"]) })),
    files: z.array(z.strictObject({ path: z.string().min(1), text: z.string() })),
    sections: z.array(z.string().min(1)),
    missing: z.array(z.string().min(1)),
    changedSections: z.array(z.string()),
    misplaced: z.array(z.string().min(1)),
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
