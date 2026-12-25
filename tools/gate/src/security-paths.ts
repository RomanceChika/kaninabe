import { globLists, parseRows } from "./ai-tool-config.ts";
import type { Facts } from "./facts.ts";
import type { Io } from "./main.ts";

/** Where the table is; the gate reads it from the base checkout. */
export const SECURITY_PATHS = "tools/gate/security-paths.tsv";

/**
 * The paths of a net diff that the table of security paths lists, each with the reasons of its rows in the order of the rows.
 * The pull request is strict when there is one; nothing that it says about itself is read. A table that is not readable stops the gate.
 */
export const securityPaths = (io: Io, diff: Facts["netDiff"]): Map<string, readonly string[]> => {
  const rows = [...parseRows(io.read(SECURITY_PATHS, true), SECURITY_PATHS)];
  const reasonsOf = (path: string): string[] => rows.filter(([glob]) => globLists(glob, path)).map(([, reason]) => reason);
  return new Map(diff.map(({ path }) => [path, reasonsOf(path)] as const).filter(([, reasons]) => reasons.length > 0));
};
