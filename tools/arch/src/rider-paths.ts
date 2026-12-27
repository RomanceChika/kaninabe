import { riderPathsSchema } from "../../gate/src/riders.ts";
import type { RiderRow } from "../../gate/src/riders.ts";
import type { Architecture } from "../../shared/src/schemas.ts";
import { finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { workUnitsSchema } from "./work-units.ts";
import type { WorkUnits } from "./work-units.ts";

const RIDERS = "arch/v3/rider-paths.json";
const BOOK = "arch/v3/interfaces.md";
const TOOL = /^tools\/([a-z0-9]+(?:-[a-z0-9]+)*)$/;

/** The paths of a module or one of its units: the directory of the module and the book. A directory that holds another module has none. */
const ofModule = (place: string, architecture: Architecture): string[] => {
  const { modules } = architecture.tree;
  const owner = modules.find((m) => m.name === place || m.units.some((u) => `${m.name}/${u}` === place));
  if (owner === undefined || modules.some((m) => m.dir.startsWith(`${owner.dir}/`))) return [];
  return [`${owner.dir}/**`, BOOK];
};

/** The only paths that a rider row of a place may have, each as it is written. A place of any other form has none. */
const pathsOfPlace = (place: string, architecture: Architecture, otherPlaces: readonly string[]): string[] => {
  const tool = otherPlaces.includes(place) ? TOOL.exec(place)?.[1] : undefined;
  return tool === undefined ? ofModule(place, architecture) : [`tools/${tool}/**`, `tools/plants/${tool}/**`];
};

/** The place of the one row that has this id. No row and two rows both give none, so that neither can agree with a place. */
const placeOf = (table: WorkUnits, id: string | undefined): string | undefined => {
  const [unit, second] = table.units.filter((u) => u.id === id);
  return second === undefined ? unit?.place : undefined;
};

const placeMessages = (what: string, written: string, place: string | undefined): string[] =>
  written === place ? [] : [`its ${what} is ${written}, and the table of the units says ${place ?? "no one place"}`];

const rowMessages = (row: RiderRow, architecture: Architecture, table: WorkUnits): string[] => {
  const host = table.units.find((u) => u.id === row.row)?.host;
  const allowed = pathsOfPlace(row.place, architecture, table.otherPlaces);
  return [
    ...placeMessages("place", row.place, placeOf(table, row.row)),
    ...placeMessages("host place", row.hostPlace, placeOf(table, host)),
    ...row.paths.filter((p) => !allowed.includes(p)).map((p) => `${p} is not a path of the place ${row.place}`),
  ];
};

/** The check `rider-paths`: each row of `arch/v3/rider-paths.json` has the place and the host place of the table of the units, and only the paths of its place. */
export const riderPathFindings = (riders: unknown, units: unknown, architecture: Architecture): Finding[] => {
  const table = workUnitsSchema.parse(units);
  return riderPathsSchema.parse(riders).rows.flatMap((row) => rowMessages(row, architecture, table).map((m) => finding("rider-paths", RIDERS, `${row.row}: ${m}`)));
};
