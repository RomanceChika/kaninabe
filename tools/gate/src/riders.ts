import { z } from "zod";
import type { Architecture } from "../../shared/src/schemas.ts";
import { globMatches } from "./glob.ts";
import type { ScopeInput } from "./input.ts";

const name = z.string().min(1);

/** `arch/v3/rider-paths.json`: the paths of each rider row and the place its host works in (read by `gate pr-scope` only). */
export const riderPathsSchema = z.strictObject({
  rule: name,
  rows: z.array(z.strictObject({ row: name, place: name, hostPlace: name, paths: z.array(name).min(1) })),
});

export type RiderPaths = z.infer<typeof riderPathsSchema>;

/**
 * The globs a rider row admits in this PR: the rows whose host (from `gate-data.json`) is the unit the PR names and
 * whose host place (from `rider-paths.json`) is the place the PR names. A rider is admitted in its host and nowhere
 * else. A row of the paths file that `gate-data.json` does not know stops the gate (the two files must agree).
 */
export const riderGlobs = (input: ScopeInput, architecture: Architecture, riderPaths: RiderPaths): string[] =>
  riderPaths.rows.flatMap((r) => {
    const row = architecture.gate.riders.rows.find((x) => x.row === r.row);
    if (row === undefined) throw new Error(`rider row ${r.row} is not in gate-data.json`);
    return row.host === input.unit && r.hostPlace === input.place ? r.paths : [];
  });

export const admittedByRider = (globs: readonly string[], path: string): boolean => globs.some((g) => globMatches(g, path));
