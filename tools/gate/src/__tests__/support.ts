import { readRootJson } from "../../../shared/src/__tests__/read-root.ts";
import { architectureSchema } from "../../../shared/src/schemas.ts";
import type { Architecture } from "../../../shared/src/schemas.ts";
import { readBook } from "../../../shared/src/book-reader.ts";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import type { ScopeInput } from "../input.ts";
import { headingsOf } from "../headings.ts";
import { prScope } from "../pr-scope.ts";
import { riderPathsSchema } from "../riders.ts";
import type { RiderPaths } from "../riders.ts";
import type { Finding } from "../finding.ts";
import type { Io } from "../main.ts";

/** The real tables of the repository, as the gate reads them at the root of the base checkout. */
export const architecture: Architecture = architectureSchema.parse({
  tree: readRootJson("arch/v3/module-tree.json"),
  gate: readRootJson("arch/v3/gate-data.json"),
});

/** A scope input with the defaults of the schema filled in; a case names only what it changes. */
export const input = (over: Partial<ScopeInput> & Pick<ScopeInput, "kind">): ScopeInput => ({
  paths: [],
  bookSections: [],
  changedLines: 10,
  reviewerLines: 0,
  sizeClass: "normal",
  released: [],
  ...over,
});

/** The architecture with one module's release row changed (the rule of release 3.1 needs a table that the real file does not hold). */
export const withRelease = (module: string, release: string): Architecture => ({
  ...architecture,
  gate: { ...architecture.gate, release: { ...architecture.gate.release, [module]: release } },
});

/** What a check returned, reduced to what the cases compare: the rule id and the offending path. */
export const brief = (findings: readonly { rule: string; path: string }[]): string[] =>
  findings.map((f) => `${f.rule} ${f.path}`);

/** The headings of the real book, by section number (what the command line reads from the base checkout). */
export const headings = headingsOf(readBook(readRoot("arch/v3/interfaces.md")));

/** The rider paths of the real design file. */
export const riderPaths: RiderPaths = riderPathsSchema.parse(readRootJson("arch/v3/rider-paths.json"));

/** `prScope` over the real book and rider paths, on the real table unless a case brings another. */
export const scope = (given: ScopeInput, table: Architecture = architecture, riders: RiderPaths = riderPaths): Finding[] =>
  prScope(given, table, headings, riders);

/**
 * The rider paths with more rows for a host of the real table (a case about what a rider may and may not lift needs rows the
 * real file does not hold). Each row has its own place; the host place is the place the PR must name to use the rows.
 */
export const withRiderRows = (
  host: string,
  hostPlace: string,
  rows: readonly { place: string; paths: readonly string[] }[],
): { table: Architecture; riders: RiderPaths } => ({
  table: {
    ...architecture,
    gate: {
      ...architecture.gate,
      riders: { ...architecture.gate.riders, rows: [...architecture.gate.riders.rows, ...rows.map((_r, i) => ({ row: `X-${i}`, host, stage: 1 }))] },
    },
  },
  riders: { ...riderPaths, rows: [...riderPaths.rows, ...rows.map((r, i) => ({ row: `X-${i}`, place: r.place, hostPlace, paths: [...r.paths] }))] },
});

/** One more rider row whose place is the host place (the usual case). */
export const withRider = (host: string, hostPlace: string, paths: readonly string[]): { table: Architecture; riders: RiderPaths } =>
  withRiderRows(host, hostPlace, [{ place: hostPlace, paths }]);

/** A fake `Io` over a table of files; what the command prints is collected in `out`. */
export const fake = (files: Record<string, string>): { readonly io: Io; readonly out: string[] } => {
  const out: string[] = [];
  return {
    out,
    io: {
      read: (path) => files[path],
      out: (line) => {
        out.push(line);
      },
    },
  };
};

/** The three design files the command reads from the base checkout. */
export const baseFiles = (): Record<string, string> => ({
  "architecture.json": readRoot("architecture.json"),
  "arch/v3/interfaces.md": readRoot("arch/v3/interfaces.md"),
  "arch/v3/rider-paths.json": readRoot("arch/v3/rider-paths.json"),
});
