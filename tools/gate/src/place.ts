import type { Architecture, ModuleRow } from "../../shared/src/schemas.ts";

/** What a PR names as its place: a module of the table, and a unit of it when it is a unit PR. */
export interface Place {
  readonly module: ModuleRow;
  readonly unit?: string;
}

/** `module` or `module/unit` of the table. A place that is not in the table, or a missing place where one is needed, stops the gate. */
export const resolvePlace = (place: string | undefined, architecture: Architecture): Place => {
  if (place === undefined) throw new Error("place is missing");
  const [name, unit, ...more] = place.split("/");
  const module = architecture.tree.modules.find((m) => m.name === name);
  if (module === undefined || more.length > 0 || (unit !== undefined && !module.units.includes(unit))) {
    throw new Error(`place ${place} is not in the table`);
  }
  return unit === undefined ? { module } : { module, unit };
};
