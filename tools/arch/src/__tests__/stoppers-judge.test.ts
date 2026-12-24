import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { main } from "../main.ts";
import { nodeIo } from "../node-io.ts";

/**
 * `arch stoppers`, the judgements that a half-right implementation would still pass (brief S0-1b-G, item 1, judgements 2 and 3).
 * Every case builds the input from the files of the repository, changes one thing, and runs the real command through the real Io.
 */
const STOPPERS = "arch/v3/stoppers.json";
const OPEN = "arch/v3/stoppers-open.json";
const IDS = "arch/v3/rule-ids.json";
const UNITS = "arch/v3/work-units.json";

const real = nodeIo(fileURLToPath(new URL("../../../../", import.meta.url)));

const rowSchema = z.looseObject({
  id: z.string(),
  state: z.string(),
  checks: z.array(z.string()).optional(),
  unsure: z.boolean().optional(),
  none: z.boolean().optional(),
});
const stoppersSchema = z.looseObject({
  rules: z.array(rowSchema),
  checks: z.array(z.looseObject({ name: z.string(), units: z.array(z.string()) })),
});
type Stoppers = z.infer<typeof stoppersSchema>;
type Run = { code: number; out: string[] };

const textOf = (path: string): string => {
  const text = real.read(path);
  if (text === undefined) throw new Error(`${path} is not there`);
  return text;
};
const stoppers = (): Stoppers => stoppersSchema.parse(JSON.parse(textOf(STOPPERS)));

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

/** True when the run is red (exit 1) and one of its lines names the value. */
const redNaming = (r: Run, value: string): boolean => r.code === 1 && r.out.some((line) => line.includes(value));

/** The table with the row of the id replaced by the row `edit` makes of it. */
const editRow = (t: Stoppers, id: string, edit: (row: Stoppers["rules"][number]) => Stoppers["rules"][number]): Stoppers => ({
  ...t,
  rules: t.rules.map((row) => (row.id === id ? edit(row) : row)),
});

const firstWithState = (state: string): string => {
  const id = stoppers().rules.find((row) => row.state === state)?.id;
  if (id === undefined) throw new Error(`the table has no row of the state ${state}`);
  return id;
};

describe("arch stoppers: every unit of a check is a row of the table of units", () => {
  it("a check with one unit that is a row and one that is not is red, and the unit that is not is named", () => {
    const real1 = stoppers().checks[0]?.units[0] ?? "";
    expect(real1).not.toBe("");
    const r = withStoppers((t) => ({ ...t, checks: [...t.checks, { name: "unit-control-check", units: [real1, "NO-UNIT-1"] }] }));
    expect(redNaming(r, "NO-UNIT-1")).toBe(true);
  });

  it("control: a check whose units are all rows of the table of units is green", () => {
    const real1 = stoppers().checks[0]?.units[0] ?? "";
    expect(withStoppers((t) => ({ ...t, checks: [...t.checks, { name: "unit-control-check", units: [real1, real1] }] })).code).toBe(0);
  });
});

describe("arch stoppers: every name of the checks of a row is a row of `checks` or an id of tools/checks.table.ts", () => {
  it("a row whose names are one that is known and one that is not is red, and the name that is not known is named", () => {
    const row = stoppers().rules.find((r) => r.state === "in-force" && (r.checks?.length ?? 0) > 0);
    const known = row?.checks?.[0] ?? "";
    expect(known).not.toBe("");
    const r = withStoppers((t) => editRow(t, row?.id ?? "", (x) => ({ ...x, checks: [known, "no-such-check"] })));
    expect(redNaming(r, "no-such-check")).toBe(true);
  });

  it("control: a row whose names are all known is green", () => {
    const row = stoppers().rules.find((r) => r.state === "in-force" && (r.checks?.length ?? 0) > 0);
    const known = row?.checks?.[0] ?? "";
    expect(withStoppers((t) => editRow(t, row?.id ?? "", (x) => ({ ...x, checks: [known, known] }))).code).toBe(0);
  });
});

describe("arch stoppers: a row that is not in force carries none of the three marks", () => {
  it("a row of the state replaced with `checks` is red, and its id is named", () => {
    const id = firstWithState("replaced");
    expect(redNaming(withStoppers((t) => editRow(t, id, (x) => ({ ...x, checks: ["arch check"] }))), id)).toBe(true);
  });

  it("a row of the state plan-record with `checks` is red, and its id is named", () => {
    const id = firstWithState("plan-record");
    expect(redNaming(withStoppers((t) => editRow(t, id, (x) => ({ ...x, checks: ["arch check"] }))), id)).toBe(true);
  });

  it("a row of the state plan-record with `unsure` or with `none` is red, and its id is named", () => {
    const id = firstWithState("plan-record");
    expect(redNaming(withStoppers((t) => editRow(t, id, (x) => ({ ...x, unsure: true }))), id)).toBe(true);
    expect(redNaming(withStoppers((t) => editRow(t, id, (x) => ({ ...x, none: true }))), id)).toBe(true);
  });
});

describe("arch stoppers: an id of the fixed set carries the mark of the set on its row", () => {
  it("an id of the set none whose row in force carries `checks` and not none is red, and the id is named", () => {
    const row = stoppers().rules.find((r) => r.state === "in-force" && (r.checks?.length ?? 0) > 0);
    const id = row?.id ?? "";
    expect(id).not.toBe("");
    const open = { ...JSON.parse(textOf(OPEN)), none: [id] };
    expect(redNaming(run({ [OPEN]: JSON.stringify(open) }), id)).toBe(true);
  });

  it("control: the same set is green when the row carries none instead of checks", () => {
    const row = stoppers().rules.find((r) => r.state === "in-force" && (r.checks?.length ?? 0) > 0);
    const id = row?.id ?? "";
    const open = { ...JSON.parse(textOf(OPEN)), none: [id] };
    const table = editRow(stoppers(), id, (x) => ({ ...x, checks: undefined, none: true }));
    expect(run({ [OPEN]: JSON.stringify(open), [STOPPERS]: JSON.stringify(table) }).code).toBe(0);
  });
});

describe("arch stoppers: the list of ids and the table of units must be there and be JSON", () => {
  it("stops with exit 2 when the list of ids is not there or is not JSON", () => {
    expect(run({ [IDS]: undefined }).code).toBe(2);
    expect(run({ [IDS]: "{" }).code).toBe(2);
  });

  it("stops with exit 2 when the table of units is not there or is not JSON", () => {
    expect(run({ [UNITS]: undefined }).code).toBe(2);
    expect(run({ [UNITS]: "{" }).code).toBe(2);
  });
});
