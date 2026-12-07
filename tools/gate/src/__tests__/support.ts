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

/** The rider paths with one more row for a host of the real table (a case about what a rider may and may not lift needs a row the real file does not hold). */
export const withRider = (host: string, hostPlace: string, paths: readonly string[]): { table: Architecture; riders: RiderPaths } => ({
  table: {
    ...architecture,
    gate: { ...architecture.gate, riders: { ...architecture.gate.riders, rows: [...architecture.gate.riders.rows, { row: "X-0", host, stage: 1 }] } },
  },
  riders: { ...riderPaths, rows: [...riderPaths.rows, { row: "X-0", place: hostPlace, hostPlace, paths: [...paths] }] },
});
