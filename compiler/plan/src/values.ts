import type { SqlScalarType } from "@kaninabe/contract/plan";
import { decimalText, holds, wholeNumber } from "@kaninabe/expr";
import type { TypedPath, ValueKind, WholeNumber } from "@kaninabe/expr";
import type { TypedValue } from "./types.ts";

/** A number that is written in the source of the framework, or that a reader has checked. */
export function fixedNumber(value: number): WholeNumber {
  const whole = wholeNumber(value);
  if (whole === null) throw new Error(`not a whole number that JavaScript holds: ${String(value)}`);
  return whole;
}

/** Whether both are values of the kind and the first is not the greater. The form is the one of `expr`, so that a constant and a condition never disagree about what a day is. */
const isAtMost = (kind: ValueKind, first: string, second: string): boolean => {
  const pathOf = (key: string): TypedPath<null> => ({ segments: [key], key, type: { kind, nullable: false, resolved: null } });
  const ast = { kind: "compare", op: "<=", path: pathOf("first"), rhs: { kind: "path", path: pathOf("second") }, span: { offset: 0, length: 0 } } as const;
  return holds({ source: "first <= second", position: "formal", ast }, (key) => (key === "first" ? first : second));
};
const isText = (text: string): boolean => isAtMost("text", text, text);
/** `ref` has no order in a spec, but a value of it equals itself. */
const isUuid = (text: string): boolean => isAtMost("ref", text, text);

/** The years 1 to 9999 in UTC: an offset can put a text of the year 1 before them, and the readers of a date-time end there. */
const isInstant = (text: string): boolean => isAtMost("datetime", "0001-01-01T00:00:00Z", text) && isAtMost("datetime", text, "9999-12-31T23:59:59.999999Z");

const MOST_LEVELS = 64;
/** Whether PostgreSQL keeps the value as JavaScript has read it: no NUL, no half of a character and no whole number that was rounded. */
const isKept = (value: unknown, levels: number): boolean => {
  if (typeof value === "string") return isText(value);
  if (typeof value === "number") return !Number.isInteger(value) || Number.isSafeInteger(value);
  if (typeof value !== "object" || value === null) return true;
  return levels > 0 && Object.entries(value).every(([key, inner]) => isText(key) && isKept(inner, levels - 1));
};
/** The one spelling that JavaScript writes: no key twice and no space. */
const isJson = (text: string): boolean => {
  try {
    const read: unknown = JSON.parse(text);
    return isKept(read, MOST_LEVELS) && JSON.stringify(read) === text;
  } catch {
    return false;
  }
};

const FORM = {
  uuid: isUuid,
  text: isText,
  "timestamp with time zone": isInstant,
  date: (text) => isAtMost("date", text, text),
  jsonb: isJson,
} as const satisfies { readonly [T in SqlScalarType]?: (text: string) => boolean };

/** An `integer` of PostgreSQL has four bytes, and a `bigint` holds every whole number of JavaScript. */
const FITS = { integer: (value) => value >= -(2 ** 31) && value < 2 ** 31, bigint: () => true } as const satisfies Record<"integer" | "bigint", (value: number) => boolean>;

const numberOf = (type: "integer" | "bigint", value: number): TypedValue | null => {
  const whole = wholeNumber(value);
  return whole !== null && FITS[type](whole) ? { type, value: whole } : null;
};
const decimalOf = (type: "numeric", text: string): TypedValue | null => {
  const value = decimalText(text);
  return value === null ? null : { type, value };
};

/** The value as a constant of the type, or null when it is no value of the type. A number is never read out of a text, nor a text out of a number. */
export function typedValue(type: SqlScalarType, value: string | number | boolean): TypedValue | null {
  switch (type) {
    case "boolean":
      return typeof value === "boolean" ? { type, value } : null;
    case "integer":
    case "bigint":
      return typeof value === "number" ? numberOf(type, value) : null;
    case "numeric":
      return typeof value === "string" ? decimalOf(type, value) : null;
    default:
      return typeof value === "string" && FORM[type](value) ? { type, value } : null;
  }
}
