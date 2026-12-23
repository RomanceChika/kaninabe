import { workUnitsSchema } from "../../arch/src/work-units.ts";
import type { WorkUnits } from "../../arch/src/work-units.ts";
import type { Files } from "./ports.ts";

export const TABLE = "arch/v3/work-units.json";

/** The table of the units of work, or why it cannot be read (the reason never holds a piece of the file). */
export type Table = { readonly status: "ok"; readonly table: WorkUnits } | { readonly status: "unreadable"; readonly reason: string };

const parse = (text: string): Table => {
  try {
    return { status: "ok", table: workUnitsSchema.parse(JSON.parse(text)) };
  } catch {
    return { status: "unreadable", reason: `${TABLE} is not a table of the units of work` };
  }
};

export const readTable = (files: Files): Table => {
  const read = files.read(TABLE);
  if (read.status === "found") return parse(read.text);
  return { status: "unreadable", reason: read.status === "missing" ? `${TABLE} is missing` : `cannot read ${TABLE}` };
};
