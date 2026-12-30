/** The made-up units of the cases about the other rules, and a record that names no unit. */
const UNITS = ["ST-99", "ST-98", "S0-2a", "A-03a", "W-1", "X-9", "E-02", "KR-1", "ST-1", "ZZMARKERZZ", undefined];

/**
 * The table of `ready.table.ts` with the made-up units added to those that the rule `ready` does not ask, so that a case about another rule does not carry
 * evidence it says nothing about. `ready.test.ts` reads the table as it is. Use: `vi.mock("../ready.table.ts", async (load) => (await import("./not-asked.ts")).withMadeUp(await load()))`.
 */
export const withMadeUp = <T extends object>(table: T): T => {
  const rows: unknown = Reflect.get(table, "notAsked");
  return { ...table, notAsked: [...(Array.isArray(rows) ? rows : []), ...UNITS.map((unit) => ({ unit, why: "a made-up unit of a case about another rule" }))] };
};
