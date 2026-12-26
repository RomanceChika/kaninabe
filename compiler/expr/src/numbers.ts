/** A whole number that JavaScript holds without rounding. Only `wholeNumber` makes one. */
export type WholeNumber = number & { readonly __whole: never };
/** An exact decimal in the one way it is written. Only `decimalText` makes one. */
export type DecimalText = string & { readonly __decimal: never };

const isWhole = (value: number): value is WholeNumber => Number.isSafeInteger(value) && !Object.is(value, -0);
export function wholeNumber(value: number): WholeNumber | null {
  return isWhole(value) ? value : null;
}

// The form of a decimal value in `@kaninabe/contract/test-data` (CT-138): a zero has no sign, and what PostgreSQL holds is wider.
const DECIMAL = /^(?:0|-?(?=[^0]|0\.\d*[1-9])(?:0|[1-9]\d{0,30}))(?:\.\d{1,30})?$/u;
const isDecimal = (text: string): text is DecimalText => DECIMAL.test(text);
export function decimalText(text: string): DecimalText | null {
  return isDecimal(text) ? text : null;
}

/** The value over ten to the power of 30, the last digit that a decimal text can have; null for another text. */
export const scaledOf = (text: string): bigint | null => {
  const [whole = "", fraction = ""] = text.split(".");
  return isDecimal(text) ? BigInt(whole + fraction.padEnd(30, "0")) : null;
};

/** Exact order of two decimal texts. A scale is no difference: `1.0` equals `1.00`. */
export function compareDecimal(a: string, b: string): -1 | 0 | 1 {
  const [left, right] = [scaledOf(a), scaledOf(b)];
  if (left === null || right === null) throw new Error("compareDecimal: not a decimal text");
  if (left === right) return 0;
  return left < right ? -1 : 1;
}
