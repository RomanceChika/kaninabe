import type { CheckRow } from "../../checks.table.ts";

/** The ids of the rows that lack a usable plant pair: a name that is empty or unknown, or one plant used for both roles. */
export const rowsWithoutPlantPair = (rows: readonly CheckRow[], plantNames: ReadonlySet<string>): string[] =>
  rows
    .filter((r) => !plantNames.has(r.red) || !plantNames.has(r.silent) || r.red === r.silent)
    .map((r) => r.id);
