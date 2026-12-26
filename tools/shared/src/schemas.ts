import { z } from "zod";

const name = z.string().min(1);
const nameList = z.array(name);
/** A text that says something: it holds at least one letter, of any script (`said` in `module-tree-check.py` asks for the same). */
const reason = z.string().regex(/\p{L}/u);

/**
 * An entry of a module (a public door that is no unit): words joined by `/`. A word holds lower-case ASCII letters, digits and `-`,
 * and starts and ends with a letter or a digit.
 */
const entryName = z.string().regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\/[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/);

/** The name of a module: one word of an entry name. With a `/` it could be the name of an entry of another module. */
const moduleName = z.string().regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/);

const moduleRow = z.strictObject({
  name: moduleName,
  division: z.enum(["contract", "compiler", "runtime", "conformance"]),
  group: z.enum(["adapter", "host"]).optional(),
  side: z.enum(["driven", "driving"]).optional(),
  tier: z.enum(["shared", "feature"]),
  dir: name,
  visibility: z.enum(["public", "library", "internal"]),
  imports: nameList,
  units: nameList,
  entries: z.array(entryName).optional(),
  /** `false`: the module has no root entry, so `@kaninabe/<name>` names nothing. */
  root: z.literal(false).optional(),
  pattern: reason.optional(),
  why_independent: reason.optional(),
}).superRefine((row, ctx) => {
  const seen = new Set<string>(row.units);
  for (const [i, entry] of (row.entries ?? []).entries()) {
    if (seen.has(entry)) ctx.addIssue({ code: "custom", path: ["entries", i], message: `${entry} is already a unit or an entry of ${row.name}` });
    seen.add(entry);
  }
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

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => new Date(d).toJSON()?.startsWith(d)).nullable();
const instant = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/).refine((t) => new Date(t).toJSON()?.startsWith(t.slice(0, -1)));
const count = z.number().int().positive();

/** `plan/dates.json`: the only place a date is written. A date that is not set is `null`; every fixed key must be present (the rows of a record may be fewer). */
export const datesSchema = z.strictObject({
  offset: z.string().regex(/^[+-](0\d|1[0-4]):[0-5]\d$/),
  start: day,
  stage1Opens: day,
  stages: z.record(z.string().regex(/^\d+$/), z.strictObject({ due: day, lanes: count })),
  checkpoints: z.record(name, z.strictObject({ due: day })),
  completion: z.strictObject({ target: day, committed: day }),
  stop: z.strictObject({
    checkpointBNotMetBy: day,
    forecastLaterThan: day,
    pointsStages0and1: z.number().positive(),
    pointsPer1000LinesFirst10ModulePrs: z.number().positive(),
    interfaceChange: z.strictObject({ windowDays: count, maxMergedContractPrs: count, sameBoundaryChanges: count }),
  }),
  wip: z.strictObject({
    maxOpenHours: z.strictObject({ externalReview: z.number().positive(), other: z.number().positive() }),
    maxIdleHours: z.number().positive(),
    maxOpen: z.record(z.string().regex(/^\d+$/), count),
  }),
  givenRestrictedFrom: instant,
});

export type Tree = z.infer<typeof treeSchema>;
export type GateData = z.infer<typeof gateSchema>;
export type Dates = z.infer<typeof datesSchema>;
export type Architecture = z.infer<typeof architectureSchema>;
export type ModuleRow = Tree["modules"][number];
