import { z } from "zod";

const name = z.string();

const mark = z.literal(true).optional();

const ruleRow = z.strictObject({
  id: name,
  state: name,
  by: z.array(name).optional(),
  checks: z.array(name).optional(),
  unsure: mark,
  none: mark,
});

/** `arch/v3/stoppers.json`: the rows of the rulings and the named checks. A shape that does not parse (a key that is not known, a mark that is not `true`) is a table that cannot be read (exit 2), not a finding. */
export const stoppersSchema = z.strictObject({
  rule: name.optional(),
  rules: z.array(ruleRow),
  checks: z.array(z.strictObject({ name, units: z.array(name) })),
});

/** `arch/v3/stoppers-open.json`: the fixed sets of the ids that may carry the mark `unsure` or `none`. */
export const stoppersOpenSchema = z.strictObject({ rule: name.optional(), unsure: z.array(name), none: z.array(name) });

/** `arch/v3/rule-ids.json`, as far as this judgement reads it. */
export const ruleIdsSchema = z.looseObject({ ids: z.array(name) });

/** The ids of `arch/v3/work-units.json`, as far as this judgement reads it. */
export const unitIdsSchema = z.looseObject({ units: z.array(z.looseObject({ id: name })) });

type Stoppers = z.infer<typeof stoppersSchema>;
type Row = Stoppers["rules"][number];

export interface StoppersInput {
  stoppers: Stoppers;
  open: z.infer<typeof stoppersOpenSchema>;
  ids: readonly string[];
  units: readonly string[];
  /** The ids of the rows of `tools/checks.table.ts`. */
  tools: readonly string[];
}

export interface StoppersResult {
  /** A line per break; each names the id, the check or the unit that breaks. */
  findings: string[];
  unsure: number;
  inForce: number;
}

const marksOf = (row: Row): string[] => [
  ...(row.checks !== undefined && row.checks.length > 0 ? ["checks"] : []),
  ...(row.none === true ? ["none"] : []),
  ...(row.unsure === true ? ["unsure"] : []),
];

const missing = (wanted: readonly string[], have: ReadonlySet<string>): string[] => wanted.filter((value) => !have.has(value));

const STATES: readonly string[] = ["in-force", "replaced", "plan-record"];

/** The values that occur more than once, each once. */
const doubles = (values: readonly string[]): string[] => [...new Set(values.filter((value, at) => values.indexOf(value) !== at))];

/** Judgement 1: every id of the list has a row (one row), and every id the table names (`id` and `by`) is in the list. */
const idFindings = ({ stoppers, ids }: StoppersInput): string[] => {
  const listed = new Set(ids);
  const rowed = new Set(stoppers.rules.map((row) => row.id));
  const named = stoppers.rules.flatMap((row) => [row.id, ...(row.by ?? [])]);
  return [
    ...doubles(stoppers.rules.map((row) => row.id)).map((id) => `${id}: the id has more than one row`),
    ...missing(ids, rowed).map((id) => `${id}: the id of the list has no row`),
    ...missing(named, listed).map((id) => `${id}: the id is not in the list of ids`),
  ];
};

/** Judgement 2: a named check is an id of `tools/checks.table.ts`, or has units, all of them rows of the table of units. */
const checkFindings = ({ stoppers, units, tools }: StoppersInput): string[] => {
  const known = new Set(units);
  const ofTools = new Set(tools);
  return [
    ...doubles(stoppers.checks.map((check) => check.name)).map((name) => `${name}: the check has more than one row`),
    ...namedUnitFindings(stoppers, known, ofTools),
  ];
};

const namedUnitFindings = (stoppers: Stoppers, known: ReadonlySet<string>, ofTools: ReadonlySet<string>): string[] =>
  stoppers.checks
    .filter((check) => !ofTools.has(check.name))
    .flatMap((check) =>
      check.units.length === 0
        ? [`${check.name}: the check names no unit`]
        : missing(check.units, known).map((unit) => `${unit}: a unit of the check ${check.name} is no row of the table of units`),
    );

/** The names of `checks` of a row that are no row of `checks` and no id of `tools/checks.table.ts`. */
const unknownNames = (row: Row, input: StoppersInput): string[] =>
  missing(row.checks ?? [], new Set([...input.stoppers.checks.map((check) => check.name), ...input.tools]));

/** The state is one of three, and `by` is the later ids of a row that is replaced (at least one) and of no other row. */
const stateFindings = (row: Row): string[] => [
  ...(STATES.includes(row.state) ? [] : [`${row.id}: the state ${row.state} is none of ${STATES.join(", ")}`]),
  ...(row.state === "replaced" && (row.by ?? []).length === 0 ? [`${row.id}: a row replaced names no later id in by`] : []),
  ...(row.state !== "replaced" && row.by !== undefined ? [`${row.id}: a row that is not replaced has by`] : []),
];

/** Judgement 3 for one row: in force has exactly one of the three; the rest has none of them. */
const rowFindings = (row: Row, input: StoppersInput): string[] => {
  const marks = marksOf(row);
  const carriesMark = row.checks !== undefined || row.unsure !== undefined || row.none !== undefined;
  if (row.state !== "in-force") return [...stateFindings(row), ...(carriesMark ? [`${row.id}: a row that is not in force carries a mark`] : [])];
  return [
    ...stateFindings(row),
    ...(marks.length === 1 ? [] : [`${row.id}: a row in force has ${marks.length} of checks, none and unsure, not exactly one`]),
    ...unknownNames(row, input).map((check) => `${check}: a name of a check of ${row.id} is no row of checks and no id of tools/checks.table.ts`),
  ];
};

/** Judgement 3 for the fixed sets: the ids that carry a mark are the ids of the set, no more and no fewer. */
const setFindings = (rows: readonly Row[], mark: "unsure" | "none", fixed: readonly string[]): string[] => {
  const marked = rows.filter((row) => row.state === "in-force" && row[mark] === true).map((row) => row.id);
  return [
    ...doubles(fixed).map((id) => `${id}: the id is twice in the fixed set ${mark}`),
    ...missing(marked, new Set(fixed)).map((id) => `${id}: the mark ${mark} is not allowed by arch/v3/stoppers-open.json`),
    ...missing(fixed, new Set(marked)).map((id) => `${id}: the id is in the fixed set ${mark} and its row has no such mark`),
  ];
};

/** Judges the stopper table; the result carries the findings and the numbers of the green line. */
export const judgeStoppers = (input: StoppersInput): StoppersResult => {
  const rows = input.stoppers.rules;
  const inForce = rows.filter((row) => row.state === "in-force");
  return {
    findings: [
      ...idFindings(input),
      ...checkFindings(input),
      ...rows.flatMap((row) => rowFindings(row, input)),
      ...setFindings(rows, "unsure", input.open.unsure),
      ...setFindings(rows, "none", input.open.none),
    ],
    unsure: inForce.filter((row) => row.unsure === true).length,
    inForce: inForce.length,
  };
};
