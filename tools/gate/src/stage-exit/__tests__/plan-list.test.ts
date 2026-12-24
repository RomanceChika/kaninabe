import { describe, expect, it } from "vitest";
import { z } from "zod";
import { readRoot } from "../../../../shared/src/__tests__/read-root.ts";
import { fake } from "../../__tests__/support.ts";
import { commands } from "../../commands.table.ts";
import { main } from "../../main.ts";
import { named, recordOf, run } from "./support.ts";

// Brief S0-2c-2a, items 1 and 8: the exit list of Stage 0 that `plan/` holds is of the form of the code, and the command is a row of the table.
// The cases do not write how many items the list has: they read the items from the file.
// The rows 1, 19 and 20 follow the brief ST-131, item 1: the rows 1 and 19 are in the list, and the row 20 is not.

const PATH = "plan/stage-exit.json";
const TEXT = readRoot(PATH);
// The shape that these cases read; the schema of the code is judged by the cases of the command, not here.
const LIST = z.object({ stages: z.array(z.object({ stage: z.string(), items: z.array(z.object({ id: z.string(), must: z.string() })) })) }).parse(JSON.parse(TEXT));
const STAGE0 = LIST.stages.find((s) => s.stage === "0");
const IDS = (STAGE0?.items ?? []).map((i) => i.id);

describe("the exit list of Stage 0 in plan/", () => {
  it("has a stage 0, with items", () => {
    expect(IDS.length).toBeGreaterThan(0);
  });

  it("passes the form of the code: a record that names every item of the list is green", () => {
    expect(run(TEXT, recordOf("0", IDS))).toEqual({ code: 0, out: ["gate stage exit: green"] });
  });

  it("is read from the file: a record with no item names every item of the file, in its order", () => {
    const r = run(TEXT, recordOf("0", []));
    expect(r.code).toBe(1);
    expect(named(r.out)).toEqual({ findings: IDS.map((id) => `exit-missing 0/${id}`), last: `gate stage exit: ${IDS.length} finding(s)` });
  });

  it.each(IDS)("names the item %s when the record leaves out only that item", (id) => {
    const r = run(TEXT, recordOf("0", IDS.filter((i) => i !== id)));
    expect(r.code).toBe(1);
    expect(named(r.out).findings).toEqual([`exit-missing 0/${id}`]);
  });

  it("has no item 8: the row 8 of the source table is not in the list", () => {
    expect(IDS).not.toContain("8");
  });

  it.each(["1", "19"])("has the item %s: the row of the source table is in the list (its sentence is read in the review)", (id) => {
    expect(IDS).toContain(id);
  });

  it("has no item 20: the guard of the product is the work of the cutover, not of Stage 0", () => {
    expect(IDS).not.toContain("20");
  });

  it("has no control character in a stage name or an item name (a name is printed on one line)", () => {
    const names = LIST.stages.flatMap((s) => [s.stage, ...s.items.map((i) => i.id)]);
    expect(names.filter((n) => /[\u0000-\u001f\u007f-\u009f]/.test(n))).toEqual([]);
  });

  it("says in each item what must be true: the sentence is not empty and the names are not repeated", () => {
    expect((STAGE0?.items ?? []).every((i) => i.must.trim() !== "" && i.must === i.must.trim())).toBe(true);
    expect(new Set(IDS).size).toBe(IDS.length);
  });
});

describe("gate stage exit as a row of the table of gate", () => {
  it("is one row, started by hand, that takes the list and the record", () => {
    const rows = commands.filter((c) => c.name === "stage exit");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.args.map((a) => a.name)).toEqual(["list", "record"]);
    expect(rows[0]?.when).toEqual(["hand"]);
  });

  it("is in the usage, and a call with too few or too many files is the usage (exit 2)", () => {
    for (const args of [[], ["stage", "exit", "only.json"], ["stage", "exit", "a.json", "b.json", "c.json"], ["stage"]]) {
      const f = fake({});
      expect(main(args, f.io)).toBe(2);
      expect(f.out.some((line) => /gate stage exit <list> <record>/.test(line))).toBe(true);
      expect(f.out.every((line) => !line.startsWith("gate: could not run"))).toBe(true);
    }
  });
});
