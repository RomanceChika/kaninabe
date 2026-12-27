// Internal to the runtime: the one check of the form of a value that a decision reads, wherever the value came from.
import type { RunRead, SqlScalarType } from "@kaninabe/contract/plan";
import { instantOf } from "../engine/instant.ts";
import type { FactScalar } from "../ports/index.ts";

/** A value that does not have the form of its column. Nobody can judge by it, so it is a fault and no refusal. The message never holds the value. */
export class FactError extends Error {}

const INSTANT = "timestamp with time zone";
/** The port promises UTC. Another offset may say the same instant, but it is not what was promised. */
const UTC = /(?:Z|\+00:00)$/u;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const DECIMAL = /^-?\d+(?:\.\d+)?$/u;
const SMALLEST = -(2 ** 31);

/** The one spelling of an id: PostgreSQL reads other spellings as the same row, and the engine compares text. */
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

/** What a value of each type looks like. A `jsonb` has no one form, so nothing is judged by it. */
type Checked = Exclude<SqlScalarType, "jsonb">;
const isOf: Readonly<Record<Checked, (value: unknown) => boolean>> = {
  uuid: isUuid,
  text: (value) => typeof value === "string",
  boolean: (value) => typeof value === "boolean",
  integer: (value) => typeof value === "number" && Number.isInteger(value) && value >= SMALLEST && value < -SMALLEST,
  bigint: (value) => Number.isSafeInteger(value),
  numeric: (value) => Number.isFinite(value) || (typeof value === "string" && DECIMAL.test(value)),
  date: (value) => typeof value === "string" && instantOf(`${value}T00:00:00Z`) !== null,
  [INSTANT]: (value) => typeof value === "string" && UTC.test(value) && instantOf(value) !== null,
};

/** Whether this version checks the form of a column of this type. */
export const isChecked = (type: SqlScalarType | undefined): type is Checked => type !== undefined && Object.hasOwn(isOf, type);

/** Whether a value has the form of a column of this type. `null` has none: whether a column may be empty is not asked here. */
export const hasForm = (type: SqlScalarType | undefined, value: unknown): boolean => isChecked(type) && isOf[type](value);

const checked = (what: string, type: SqlScalarType | undefined, value: FactScalar): FactScalar => {
  if (value !== null && !hasForm(type, value)) throw new FactError(`${what} came in a form that its type does not have`);
  return value;
};

/** The time of a decision, by the same check as a column that holds a time. */
export function timeOf(value: string): string {
  if (value === null) throw new FactError("the time of the decision is missing");
  checked("the time of the decision", INSTANT, value);
  return value;
}

type Row = Readonly<Record<string, FactScalar>>;

/** The columns that the plan names, each read once, and no other. */
const columnsOf = ({ table, fields, types }: RunRead, row: Row, lack: "is a fault" | "is left out"): Row => {
  if (typeof row !== "object" || Array.isArray(row)) throw new FactError(`what was read of ${table} is no row`);
  return Object.fromEntries(
    fields.flatMap((field): (readonly [string, FactScalar])[] => {
      const value = Object.hasOwn(row, field) ? row[field] : undefined;
      if (value !== undefined) return [[field, checked(`${table}.${field}`, Object.hasOwn(types, field) ? types[field] : undefined, value)]];
      if (lack === "is left out") return [];
      throw new FactError(`${table} was read without ${field}`);
    }),
  );
};

/** The row that the executor read. A column that is left out is a fault, and not an empty one. */
export const factsOf = (read: RunRead, row: Row | null): Row | null => (row === null ? null : columnsOf(read, row, "is a fault"));

/** The row that a screen shows, which may lack a column. */
export const shownFactsOf = (read: RunRead, row: Row | null): Row | null => (row === null ? null : columnsOf(read, row, "is left out"));
