import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { checkRows } from "../../../checks.table.ts";
import type { CommandRow } from "../../../shared/src/commands.ts";
import { commands } from "../commands.table.ts";
import { main } from "../main.ts";
import { nodeIo } from "../node-io.ts";

/**
 * `arch stoppers` over the tables of the repository (brief S0-1b-G). Every case reads the real files through the real Io and
 * changes one of them on the way, so the table of the repository itself is what is judged.
 * `arch/v3/stoppers-open.json` holds the fixed sets: the ids that may carry the mark `unsure` or `none` (they only shrink).
 */
const STOPPERS = "arch/v3/stoppers.json";
const OPEN = "arch/v3/stoppers-open.json";
const IDS = "arch/v3/rule-ids.json";
const UNITS = "arch/v3/work-units.json";

/**
 * The ids of the fixed sets as this unit wrote them, letter for letter. The sets of the repository may lose ids; they may not
 * gain one, and an id may not be swapped for another. An id is not added here after this unit.
 */
const UNSURE_OF_THIS_UNIT: readonly string[] = [
  "P2", "P3", "P5", "P6", "P7", "P8", "P9", "P11", "P12", "P13", "P14", "R1", "R2", "R3", "R4", "R5", "R6", "R7",
  "R8", "R9", "R10", "R11", "R12", "R14", "R15", "R17", "R20", "R21", "R22", "R23", "R25", "R26", "R27", "R28", "R29", "R30",
  "R31", "R32", "R33", "R34", "R36", "R37", "R39", "R40", "R41", "R42", "R43", "R46", "R47", "R48", "R49", "R50", "R51", "R52",
  "R53", "R54", "R55", "R56", "R57", "R58", "R59", "R60", "R61", "R62", "R63", "R64", "R65", "R66", "R67", "R68", "R71", "R72",
  "R73", "R74", "R77", "R81", "R84", "R85", "R86", "R87", "R89", "R97", "R98", "R99", "R100", "R103", "R104", "R108", "R109", "R112",
  "R113", "R116", "R118", "R120", "R123", "R131", "R132", "R134", "R136", "R137", "R140", "R141", "R142", "R144", "R145", "R146", "R147", "P15",
];
const NONE_OF_THIS_UNIT: readonly string[] = [];

const real = nodeIo(fileURLToPath(new URL("../../../../", import.meta.url)));

const stoppersSchema = z.looseObject({
  rules: z.array(
    z.looseObject({
      id: z.string(),
      state: z.string(),
      by: z.array(z.string()).optional(),
      checks: z.array(z.string()).optional(),
      unsure: z.boolean().optional(),
      none: z.boolean().optional(),
    }),
  ),
  checks: z.array(z.looseObject({ name: z.string(), units: z.array(z.string()) })),
});
const openSchema = z.looseObject({ unsure: z.array(z.string()), none: z.array(z.string()) });
const idsSchema = z.looseObject({ rule: z.string(), ids: z.array(z.string()) });
const unitsSchema = z.looseObject({ units: z.array(z.looseObject({ id: z.string() })) });

type Stoppers = z.infer<typeof stoppersSchema>;
type Row = Stoppers["rules"][number];
type Open = z.infer<typeof openSchema>;
type Run = { code: number; out: string[] };

const textOf = (path: string): string => {
  const text = real.read(path);
  if (text === undefined) throw new Error(`${path} is not there`);
  return text;
};

const stoppers = (): Stoppers => stoppersSchema.parse(JSON.parse(textOf(STOPPERS)));
const open = (): Open => openSchema.parse(JSON.parse(textOf(OPEN)));

/** The exit code and the lines of `arch stoppers` when the named files have the given text (`undefined`: the file is not there). */
const run = (over: Record<string, string | undefined> = {}): Run => {
  const out: string[] = [];
  const code = main(["stoppers"], {
    ...real,
    read: (path) => (path in over ? over[path] : real.read(path)),
    write: () => undefined,
    out: (line) => {
      out.push(line);
    },
  });
  return { code, out };
};

const withStoppers = (edit: (table: Stoppers) => Stoppers): Run => run({ [STOPPERS]: JSON.stringify(edit(stoppers())) });

/** The row of the id with its three marks taken off and the given ones put on. */
const marked = (t: Stoppers, id: string, marks: Partial<Pick<Row, "checks" | "unsure" | "none">>): Stoppers => ({
  ...t,
  rules: t.rules.map((row) => (row.id === id ? { ...row, checks: undefined, unsure: undefined, none: undefined, ...marks } : row)),
});

/** `arch stoppers` when the table and the fixed sets are the edited ones. */
const withBoth = (table: Stoppers, sets: Open): Run => run({ [STOPPERS]: JSON.stringify(table), [OPEN]: JSON.stringify({ ...JSON.parse(textOf(OPEN)), ...sets }) });

const inForce = (t: Stoppers): Row[] => t.rules.filter((row) => row.state === "in-force");

/** The id of the first row the predicate holds for; the test fails when the table has none. */
const idWhere = (holds: (row: Row) => boolean): string => {
  const id = stoppers().rules.find(holds)?.id;
  if (id === undefined) throw new Error("the table has no such row");
  return id;
};
const withChecks = (): string => idWhere((row) => row.checks !== undefined);
const withUnsure = (): string => idWhere((row) => row.unsure === true);
const aName = (): string => stoppers().checks[0]?.name ?? "";

/** The line of a green run: how many rows in force carry the mark `unsure`. */
const unsureLine = (t: Stoppers): string => `arch stoppers: unsure ${inForce(t).filter((row) => row.unsure === true).length} of ${inForce(t).length} in force`;

/** True when the run is red (exit 1) and one of its lines names the value. */
const redNaming = (r: Run, value: string): boolean => r.code === 1 && r.out.some((line) => line.includes(value));

describe("arch stoppers: the tables of the repository", () => {
  it("is green (exit 0) on the tables as they are", () => {
    expect(run().code).toBe(0);
  });

  it("is a command of the table of `arch`, started by hand", () => {
    const rows: readonly CommandRow[] = commands;
    expect(rows.find((row) => row.name === "stoppers")?.when).toEqual(["hand"]);
  });

  it("reads a list of ids whose rule sentence names the table, not a document that is not here", () => {
    const { rule } = idsSchema.parse(JSON.parse(textOf(IDS)));
    expect(rule).toContain(STOPPERS);
    expect(rule).not.toContain("stoppers.md");
  });
});

describe("arch stoppers: every id of the list has a row, and the table names no other id", () => {
  it("plant, a ruling without a row: an id added to the list is red and is named", () => {
    const list = idsSchema.parse(JSON.parse(textOf(IDS)));
    expect(redNaming(run({ [IDS]: JSON.stringify({ ...list, ids: [...list.ids, "R999"] }) }), "R999")).toBe(true);
  });

  it("a row taken out of the table is red, and its id is named", () => {
    const last = stoppers().rules.at(-1)?.id ?? "";
    expect(last).not.toBe("");
    expect(redNaming(withStoppers((t) => ({ ...t, rules: t.rules.slice(0, -1) })), last)).toBe(true);
  });

  it("a row whose id the list does not have is red, and the id is named", () => {
    expect(redNaming(withStoppers((t) => ({ ...t, rules: [...t.rules, { id: "P999", state: "in-force" }] })), "P999")).toBe(true);
  });

  it("a `by` that names an id the list does not have is red, and the id is named", () => {
    const replaced = stoppers().rules.find((row) => row.by !== undefined)?.id ?? "";
    expect(replaced).not.toBe("");
    const r = withStoppers((t) => ({ ...t, rules: t.rules.map((row) => (row.id === replaced ? { ...row, by: ["R998"] } : row)) }));
    expect(redNaming(r, "R998")).toBe(true);
  });
});

describe("arch stoppers: every named check is in tools/checks.table.ts or has a unit of the table of units", () => {
  it("plant, a check without a unit: a check that names no unit is red, and the check is named", () => {
    expect(redNaming(withStoppers((t) => ({ ...t, checks: [...t.checks, { name: "no-such-check", units: [] }] })), "no-such-check")).toBe(true);
  });

  it("a check whose unit is no row of the table of units is red, and the unit is named", () => {
    expect(redNaming(withStoppers((t) => ({ ...t, checks: [...t.checks, { name: "no-such-check", units: ["NO-UNIT-1"] }] })), "NO-UNIT-1")).toBe(true);
  });

  it("reads the table of units of the repository: a unit taken out of it is red, and the unit is named", () => {
    const unit = stoppers().checks[0]?.units[0] ?? "";
    expect(unit).not.toBe("");
    const table = unitsSchema.parse(JSON.parse(textOf(UNITS)));
    const r = run({ [UNITS]: JSON.stringify({ ...table, units: table.units.filter((row) => row.id !== unit) }) });
    expect(redNaming(r, unit)).toBe(true);
  });

  it("control: a check that tools/checks.table.ts has needs no unit of the table of units", () => {
    const [first] = checkRows;
    expect(withStoppers((t) => ({ ...t, checks: [...t.checks, { name: first.id, units: ["NO-UNIT-1"] }] })).code).toBe(0);
    expect(withStoppers((t) => ({ ...t, checks: [...t.checks, { name: first.id, units: [] }] })).code).toBe(0);
  });
});

describe("arch stoppers: a table that cannot be read", () => {
  it("stops with exit 2 when the table is not there or is not JSON", () => {
    expect(run({ [STOPPERS]: undefined }).code).toBe(2);
    expect(run({ [STOPPERS]: "{" }).code).toBe(2);
  });

  it("stops with exit 2 when the fixed sets are not there or are not JSON", () => {
    expect(run({ [OPEN]: undefined }).code).toBe(2);
    expect(run({ [OPEN]: "{" }).code).toBe(2);
  });
});

describe("arch stoppers: a row in force has exactly one of the names of its checks, the mark none, the mark unsure", () => {
  it("a row in force with none of the three is red, and its id is named; an empty list of checks is none of the three", () => {
    const id = withChecks();
    expect(redNaming(withStoppers((t) => marked(t, id, {})), id)).toBe(true);
    expect(redNaming(withStoppers((t) => marked(t, id, { checks: [] })), id)).toBe(true);
  });

  it("a row in force with two of the three is red, and its id is named", () => {
    const id = withUnsure();
    expect(aName()).not.toBe("");
    expect(redNaming(withStoppers((t) => marked(t, id, { checks: [aName()], unsure: true })), id)).toBe(true);
  });

  it("a name of a check that is no row of `checks` and no id of tools/checks.table.ts is red, and the name is named", () => {
    const id = withChecks();
    expect(redNaming(withStoppers((t) => marked(t, id, { checks: ["no-such-check"] })), "no-such-check")).toBe(true);
  });

  it("control: an id of tools/checks.table.ts is a name of a check", () => {
    const id = withChecks();
    const [first] = checkRows;
    expect(withStoppers((t) => marked(t, id, { checks: [first.id] })).code).toBe(0);
  });

  it("a row that is not in force carries none of the three, even when the fixed sets have its id", () => {
    const id = idWhere((row) => row.state !== "in-force");
    const sets = open();
    expect(redNaming(withBoth(marked(stoppers(), id, { unsure: true }), { ...sets, unsure: [...sets.unsure, id] }), id)).toBe(true);
    expect(redNaming(withBoth(marked(stoppers(), id, { checks: [aName()] }), sets), id)).toBe(true);
  });
});

describe("arch stoppers: the marks unsure and none are allowed only on the ids of the fixed sets", () => {
  it("plant, a mark outside the fixed set: an id the fixed set does not have, marked unsure, is red and is named", () => {
    const id = withChecks();
    expect(open().unsure).not.toContain(id);
    expect(redNaming(withStoppers((t) => marked(t, id, { unsure: true })), id)).toBe(true);
  });

  it("an id the fixed set does not have, marked none, is red and is named", () => {
    const id = withChecks();
    expect(open().none).not.toContain(id);
    expect(redNaming(withStoppers((t) => marked(t, id, { none: true })), id)).toBe(true);
  });

  it("control: the mark none is green on an id of the fixed set, and red when the row carries unsure instead", () => {
    const id = withChecks();
    const sets = open();
    const added = { ...sets, none: [...sets.none, id] };
    expect(withBoth(marked(stoppers(), id, { none: true }), added).code).toBe(0);
    expect(redNaming(withBoth(marked(stoppers(), id, { unsure: true }), added), id)).toBe(true);
  });

  it("an id of the fixed set whose row does not carry the mark is red, and the id is named", () => {
    const id = withUnsure();
    expect(redNaming(withStoppers((t) => marked(t, id, { checks: [aName()] })), id)).toBe(true);
  });

  it("the fixed sets are the ones of this unit or smaller: every id is a row in force and an id of the list of this unit", () => {
    const ids = new Set(inForce(stoppers()).map((row) => row.id));
    const sets = open();
    expect(new Set(UNSURE_OF_THIS_UNIT).size).toBe(108);
    expect([...sets.unsure, ...sets.none].filter((id) => !ids.has(id))).toEqual([]);
    expect(sets.unsure.filter((id) => !UNSURE_OF_THIS_UNIT.includes(id))).toEqual([]);
    expect(sets.none.filter((id) => !NONE_OF_THIS_UNIT.includes(id))).toEqual([]);
    expect(new Set(sets.unsure).size).toBe(sets.unsure.length);
    expect(new Set(sets.none).size).toBe(sets.none.length);
  });
});

describe("arch stoppers: a green run says how many rows are unsure", () => {
  it("the tables as they are: one line with the number of rows marked unsure and the number of rows in force", () => {
    const r = run();
    expect(r.code).toBe(0);
    expect(r.out.filter((line) => line.includes("unsure"))).toEqual([unsureLine(stoppers())]);
  });

  it("control: the number follows the table when an id leaves the fixed set and its row gets a check", () => {
    const id = withUnsure();
    const sets = open();
    const table = marked(stoppers(), id, { checks: [aName()] });
    const r = withBoth(table, { ...sets, unsure: sets.unsure.filter((other) => other !== id) });
    expect(r.code).toBe(0);
    expect(unsureLine(table)).not.toBe(unsureLine(stoppers()));
    expect(r.out.filter((line) => line.includes("unsure"))).toEqual([unsureLine(table)]);
  });
});
