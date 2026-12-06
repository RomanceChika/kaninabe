import { z } from "zod";

const name = z.string().min(1);
const nameList = z.array(name);

const moduleRow = z.strictObject({
  name,
  division: z.enum(["contract", "compiler", "runtime", "conformance"]),
  group: z.enum(["adapter", "host"]).optional(),
  side: z.enum(["driven", "driving"]).optional(),
  tier: z.enum(["shared", "feature"]),
  dir: name,
  visibility: z.enum(["public", "library", "internal"]),
  imports: nameList,
  units: nameList,
  pattern: name.optional(),
  why_independent: name.optional(),
});

/** `arch/v3/module-tree.json`: the tree, as written for this repository. */
export const treeSchema = z.strictObject({
  ruling: name,
  modules: z.array(moduleRow).min(1),
  unitImports: z.record(name, z.record(name, nameList)),
  unitBans: z.record(name, nameList),
  libraryUnits: nameList,
  libraryUnitImports: z.record(name, nameList),
  layers: z.array(z.strictObject({ name, kinds: nameList })),
  unitLayer: z.record(name, name),
  joinUnits: z.record(name, nameList),
});

const route = z.strictObject({
  command: name,
  target: name,
  since: z.number().int().nonnegative(),
  row: name,
});

const rows = z.array(z.strictObject({ row: name, host: name, stage: z.number().int().nonnegative() }));

/** `arch/v3/gate-data.json`: what the gates read and the tree does not hold. */
export const gateSchema = z.strictObject({
  source: name,
  release: z.record(name, z.string().regex(/^\d+\.\d+$/)),
  freeze: z.strictObject({
    rule: name,
    allow: nameList,
    allowRootFiles: nameList,
    frozen: nameList,
    note: name.optional(),
  }),
  dated: z.strictObject({ rule: name, rows: z.array(z.unknown()) }),
  riders: z.strictObject({ rule: name, rows }),
  routes: z.array(route),
  distribution: z.strictObject({ form: name, note: name }),
});

/** `architecture.json`: both source files, side by side (brief S0-1a, section 12.3). */
export const architectureSchema = z.strictObject({ tree: treeSchema, gate: gateSchema });

const sha = z.string().regex(/^[0-9a-f]{40}$/);
const answerLink = z
  .string()
  .regex(/^https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/pull\/[1-9][0-9]*#issuecomment-[1-9][0-9]*$/);

/** The two lines of the review record that name the head, by role (`scripts/check-review-record.sh` reads them today). */
export const reviewRecordSchema = z.strictObject({ "reviewer-a": sha, "reviewer-b": sha });

const answer = z.strictObject({ sha, link: answerLink });
const commentId = (link: string): string => link.slice(link.lastIndexOf("-") + 1);

/** The basis lines of the record (`scripts/check-basis-record.sh`), in the order the script reads them. */
export const basisRecordSchema = z
  .strictObject({
    first: sha.optional(),
    prev: z.array(sha),
    basis: sha,
    "reviewer-a": answer,
    "reviewer-b": answer,
  })
  .refine((r) => r["reviewer-a"].sha === r.basis && r["reviewer-b"].sha === r.basis, {
    message: "both answers must name the basis commit",
  })
  .refine((r) => commentId(r["reviewer-a"].link) !== commentId(r["reviewer-b"].link), {
    message: "the two answers must be two different comments",
  })
  .refine((r) => r.first !== undefined || r.prev.length === 0, {
    message: "basis-prev needs basis-first",
  });

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** `plan/dates.json`: the only place a date is written. */
export const datesSchema = z.strictObject({
  start: day,
  stages: z.record(z.string().regex(/^\d+$/), z.strictObject({ due: day, lanes: z.number().int().positive() })),
  checkpoints: z.record(name, z.strictObject({ due: day })),
  completion: z.strictObject({ target: day, committed: day }),
  stop: z.strictObject({
    checkpointBNotMetBy: day,
    forecastLaterThan: day,
    pointsStages0and1: z.number().positive(),
    pointsPer1000LinesFirst10ModulePrs: z.number().positive(),
  }),
  wip: z.strictObject({
    maxOpenHours: z.strictObject({ externalReview: z.number().positive(), other: z.number().positive() }),
    maxIdleHours: z.number().positive(),
    maxOpen: z.record(z.string().regex(/^\d+$/), z.number().int().positive()),
  }),
});

export type Tree = z.infer<typeof treeSchema>;
export type GateData = z.infer<typeof gateSchema>;
export type Architecture = z.infer<typeof architectureSchema>;
export type ModuleRow = Tree["modules"][number];
