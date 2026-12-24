import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { main } from "../main.ts";
import { nodeIo } from "../node-io.ts";

/**
 * `arch stoppers`, the shape of the table and of the fixed sets (brief S0-1b-G, items 1 and 10).
 * A break of the values (a double, a state out of the three, `by` that does not fit the state) is a finding (exit 1) that names the value.
 * A break of the form (a key that is not known, a mark that is not `true`) is a table that cannot be read (exit 2) that names the key.
 * Each case changes one thing of the real table and runs the real command.
 */
const STOPPERS = "arch/v3/stoppers.json";
const OPEN = "arch/v3/stoppers-open.json";

const real = nodeIo(fileURLToPath(new URL("../../../../", import.meta.url)));

const rowSchema = z.looseObject({ id: z.string(), state: z.string() });
const tableSchema = z.looseObject({ rules: z.array(rowSchema), checks: z.array(z.looseObject({ name: z.string() })) });
const openSchema = z.looseObject({ unsure: z.array(z.string()), none: z.array(z.string()) });
type Row = z.infer<typeof rowSchema>;
type Table = z.infer<typeof tableSchema>;
type Run = { code: number; out: string[] };

const textOf = (path: string): string => {
  const text = real.read(path);
  if (text === undefined) throw new Error(`${path} is not there`);
  return text;
};
const table = (): Table => tableSchema.parse(JSON.parse(textOf(STOPPERS)));
const open = (): z.infer<typeof openSchema> => openSchema.parse(JSON.parse(textOf(OPEN)));

const run = (over: Record<string, string>): Run => {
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
const withTable = (edit: (t: Table) => Table): Run => run({ [STOPPERS]: JSON.stringify(edit(table())) });
const withOpen = (edit: (o: ReturnType<typeof open>) => ReturnType<typeof open>): Run => run({ [OPEN]: JSON.stringify(edit(open())) });

/** The run is red with the exit code and a line names the value. */
const failsNaming = (r: Run, code: 1 | 2, value: string): boolean => r.code === code && r.out.some((line) => line.includes(value));

const rowOf = (state: string, wanted: (row: Row) => boolean = () => true): Row => {
  const row = table().rules.find((r) => r.state === state && wanted(r));
  if (row === undefined) throw new Error(`the table has no such row of the state ${state}`);
  return row;
};
const unsureRow = (): Row => rowOf("in-force", (r) => r.unsure === true);
const checksRow = (): Row => rowOf("in-force", (r) => Array.isArray(r.checks));
const edit = (t: Table, id: string, change: (row: Row) => Row): Table => ({ ...t, rules: t.rules.map((r) => (r.id === id ? change(r) : r)) });

describe("arch stoppers: the table as it is", () => {
  it("control: the real table and the real sets are green", () => {
    expect(run({}).code).toBe(0);
  });
});

describe("arch stoppers: an id has one row", () => {
  it("a second row of an id that is unsure is red, and the id is named", () => {
    const id = unsureRow().id;
    expect(failsNaming(withTable((t) => ({ ...t, rules: [...t.rules, { id, state: "in-force", unsure: true }] })), 1, id)).toBe(true);
  });

  it("a second row in force with `checks` of an id that is unsure is red, and the id is named", () => {
    const id = unsureRow().id;
    const known = z.array(z.string()).parse(checksRow().checks);
    expect(failsNaming(withTable((t) => ({ ...t, rules: [...t.rules, { id, state: "in-force", checks: known }] })), 1, id)).toBe(true);
  });

  it("a row of the state replaced added for an id that is in force is red, and the id is named", () => {
    const id = checksRow().id;
    const by = rowOf("in-force", (r) => r.id !== id).id;
    expect(failsNaming(withTable((t) => ({ ...t, rules: [...t.rules, { id, state: "replaced", by: [by] }] })), 1, id)).toBe(true);
  });
});

describe("arch stoppers: a check has one row", () => {
  it("two rows of `checks` with the same name are red, and the name is named", () => {
    const first = table().checks[0];
    const name = String(first?.name);
    expect(failsNaming(withTable((t) => ({ ...t, checks: [...t.checks, { ...first, name }] })), 1, name)).toBe(true);
  });
});

describe("arch stoppers: a fixed set has an id once", () => {
  it("the set unsure with an id twice is red, and the id is named", () => {
    const id = open().unsure[0] ?? "";
    expect(id).not.toBe("");
    expect(failsNaming(withOpen((o) => ({ ...o, unsure: [...o.unsure, id] })), 1, id)).toBe(true);
  });

  it("the set none with an id twice is red, and the id is named", () => {
    const id = unsureRow().id;
    const table1 = edit(table(), id, (r) => ({ id: r.id, state: r.state, none: true }));
    const r = run({ [STOPPERS]: JSON.stringify(table1), [OPEN]: JSON.stringify({ ...open(), unsure: open().unsure.filter((x) => x !== id), none: [id, id] }) });
    expect(failsNaming(r, 1, id)).toBe(true);
  });
});

describe("arch stoppers: the state is one of three", () => {
  it("a state that is none of the three is red, even when the row has lost its `checks`, and the state is named", () => {
    const id = checksRow().id;
    expect(failsNaming(withTable((t) => edit(t, id, (r) => ({ id: r.id, state: "in-forse" }))), 1, "in-forse")).toBe(true);
  });
});

describe("arch stoppers: `by` is of the rows that are replaced", () => {
  it("a row replaced without `by` is red, and its id is named", () => {
    const row = rowOf("replaced");
    expect(failsNaming(withTable((t) => edit(t, row.id, (r) => ({ id: r.id, state: r.state }))), 1, row.id)).toBe(true);
  });

  it("a row replaced with an empty `by` is red, and its id is named", () => {
    const row = rowOf("replaced");
    expect(failsNaming(withTable((t) => edit(t, row.id, (r) => ({ ...r, by: [] }))), 1, row.id)).toBe(true);
  });

  it("a row in force with `by` is red, and its id is named", () => {
    const row = checksRow();
    const by = rowOf("in-force", (r) => r.id !== row.id).id;
    expect(failsNaming(withTable((t) => edit(t, row.id, (r) => ({ ...r, by: [by] }))), 1, row.id)).toBe(true);
  });

  it("a row of the state plan-record with `by` is red, and its id is named", () => {
    const row = rowOf("plan-record", () => true);
    const by = rowOf("in-force", () => true).id;
    expect(failsNaming(withTable((t) => edit(t, row.id, (r) => ({ ...r, by: [by] }))), 1, row.id)).toBe(true);
  });
});

describe("arch stoppers: a form that is not read is a table that cannot be read", () => {
  it("a mark `unsure` that is not `true` stops with exit 2 and names the mark", () => {
    const row = checksRow();
    expect(failsNaming(withTable((t) => edit(t, row.id, (r) => ({ ...r, unsure: false }))), 2, "unsure")).toBe(true);
  });

  it("a mark `none` that is not `true` stops with exit 2 and names the mark", () => {
    const row = checksRow();
    expect(failsNaming(withTable((t) => edit(t, row.id, (r) => ({ ...r, none: false }))), 2, "none")).toBe(true);
  });

  it("a key of a row that is not known stops with exit 2 and names the key", () => {
    const row = unsureRow();
    expect(failsNaming(withTable((t) => edit(t, row.id, (r) => ({ ...r, unsuer: true }))), 2, "unsuer")).toBe(true);
  });

  it("a key of a row of `checks` that is not known stops with exit 2 and names the key", () => {
    expect(failsNaming(withTable((t) => ({ ...t, checks: t.checks.map((c, i) => (i === 0 ? { ...c, unitz: [] } : c)) })), 2, "unitz")).toBe(true);
  });

  it("a key of the table that is not known stops with exit 2 and names the key", () => {
    expect(failsNaming(withTable((t) => ({ ...t, rulez: [] })), 2, "rulez")).toBe(true);
  });

  it("a key of the fixed sets that is not known stops with exit 2 and names the key", () => {
    expect(failsNaming(withOpen((o) => ({ ...o, unsuer: [] })), 2, "unsuer")).toBe(true);
  });
});
