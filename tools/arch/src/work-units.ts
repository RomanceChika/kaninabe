import { z } from "zod";
import type { Architecture } from "../../shared/src/schemas.ts";

const name = z.string().min(1);
const count = z.number().int().nonnegative();

const unitRow = z.strictObject({
  id: name,
  release: z.string().regex(/^\d+\.\d+$/),
  stage: count,
  kind: name,
  place: name,
  code: count,
  tests: count,
  carried: count,
  docs: count,
  deps: z.array(name),
  sizeClass: name,
  host: name.optional(),
  splitDue: name.optional(),
});

/** `arch/v3/work-units.json`: one row per unit of work. A shape that does not parse is a table that cannot be read (exit 2), not a finding. */
export const workUnitsSchema = z.strictObject({
  rule: name,
  otherPlaces: z.array(name),
  units: z.array(unitRow),
});

export type WorkUnits = z.infer<typeof workUnitsSchema>;
type UnitRow = WorkUnits["units"][number];

export type UnitFindingId =
  | "unit-duplicate"
  | "unit-cycle"
  | "pr-cycle"
  | "unit-dep-missing"
  | "unit-host-missing"
  | "host-cycle"
  | "unit-place-missing"
  | "pr-size"
  | "rider-host"
  | "rider-row-missing";

/** A finding is a line `<id> <unit>[: <message>]`; `unit` is the row it names (a rider row, for the two `rider-*` ids). */
export interface UnitFinding {
  readonly id: UnitFindingId;
  readonly unit: string;
  readonly message: string;
}

/** No PR above this many changed code and test lines (the rule line of the table). */
export const PR_LINE_LIMIT = 1800;

type Edges = ReadonlyMap<string, readonly string[]>;

/** The nodes that can reach themselves through one edge or more (the nodes of the edge map that are on a cycle). An edge may end at a node the map does not have. */
const onCycle = (edges: Edges): Set<string> => {
  const found = new Set<string>();
  for (const [start, firstSteps] of edges) {
    const seen = new Set<string>();
    const stack = [...firstSteps];
    for (let next = stack.pop(); next !== undefined; next = stack.pop()) {
      if (seen.has(next)) continue;
      seen.add(next);
      stack.push(...(edges.get(next) ?? []));
    }
    if (seen.has(start)) found.add(start);
  }
  return found;
};

const known = (architecture: Architecture, table: WorkUnits): Set<string> =>
  new Set([...architecture.tree.modules.flatMap((m) => [m.name, ...m.units.map((u) => `${m.name}/${u}`)]), ...table.otherPlaces]);

/** Where the host chain of a row ends: the host-less row whose PR the row lands in, a missing row, or a circle. */
type Landing = { readonly root: string } | "missing" | "circle";

const landingOf = (byId: ReadonlyMap<string, UnitRow>, row: UnitRow): Landing => {
  const seen = new Set<string>();
  let at = row;
  while (at.host !== undefined) {
    if (seen.has(at.id)) return "circle";
    seen.add(at.id);
    const next = byId.get(at.host);
    if (next === undefined) return "missing";
    at = next;
  }
  return { root: at.id };
};

const rootOf = (landing: Landing | undefined): string | undefined => (typeof landing === "object" ? landing.root : undefined);

const sizeCounted = (row: UnitRow): boolean => row.release === "3.0" && row.sizeClass === "normal" && row.splitDue === undefined;

/** Judges the table of the units against the tree (the places) and the riders of the gate data. The findings come in table order within each id. */
export const judgeWorkUnits = (table: WorkUnits, architecture: Architecture): UnitFinding[] => {
  const rows = table.units;
  const byId = new Map<string, UnitRow>();
  const findings: UnitFinding[] = [];
  const add = (id: UnitFindingId, unit: string, message: string): void => {
    findings.push({ id, unit, message });
  };
  for (const row of rows) {
    if (byId.has(row.id)) add("unit-duplicate", row.id, "two rows have this id");
    else byId.set(row.id, row);
  }
  const unique = [...byId.values()];
  const landings = new Map(unique.map((row) => [row.id, landingOf(byId, row)]));
  const roots = new Map(unique.map((row) => [row.id, rootOf(landings.get(row.id))]));

  const depEdges: Edges = new Map(unique.map((row) => [row.id, row.deps]));
  const cyclic = onCycle(depEdges);
  for (const row of unique) if (cyclic.has(row.id)) add("unit-cycle", row.id, "this row is on a cycle of deps");

  const prEdges = new Map<string, string[]>();
  for (const row of unique) {
    const from = roots.get(row.id);
    if (from === undefined) continue;
    const into = prEdges.get(from) ?? [];
    for (const dep of new Set(row.deps)) {
      const to = roots.get(dep);
      if (to !== undefined && to !== from) into.push(to);
    }
    prEdges.set(from, into);
  }
  const prCyclic = onCycle(prEdges);
  for (const row of unique) if (prCyclic.has(row.id)) add("pr-cycle", row.id, "the PR of this row is on a cycle of PRs");

  for (const row of unique) for (const dep of new Set(row.deps)) if (!byId.has(dep)) add("unit-dep-missing", row.id, dep);
  for (const row of unique) if (row.host !== undefined && !byId.has(row.host)) add("unit-host-missing", row.id, row.host);
  for (const row of unique) if (landings.get(row.id) === "circle") add("host-cycle", row.id, "the hosts of this row never end at a row without a host");

  const places = known(architecture, table);
  for (const row of unique) for (const place of new Set(row.place.split(" + "))) if (!places.has(place)) add("unit-place-missing", row.id, place);

  for (const row of unique) {
    if (row.host !== undefined || !sizeCounted(row)) continue;
    const lines = unique.filter((r) => roots.get(r.id) === row.id).reduce((n, r) => n + r.code + r.tests, 0);
    if (lines > PR_LINE_LIMIT) add("pr-size", row.id, `${lines} code and test lines (limit ${PR_LINE_LIMIT})`);
  }

  for (const rider of architecture.gate.riders.rows) {
    const row = byId.get(rider.row);
    if (row === undefined) add("rider-row-missing", rider.row, "no row of the table has this id");
    else if (row.host !== rider.host) add("rider-host", rider.row, `the gate data says ${rider.host}, the table says ${row.host ?? "no host"}`);
  }
  return findings;
};
