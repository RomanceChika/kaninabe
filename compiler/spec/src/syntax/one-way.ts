import { FAILSAFE_SCHEMA, Type } from "js-yaml";

const NUMBER = /^(-?)(\d+)(?:\.(\d+))?(?:e([-+]\d+))?$/u;

/** Without the zeros at the end. A pattern would try again at every zero. */
function withoutLastZeros(digits: string): string {
  let end = digits.length;
  while (digits.charAt(end - 1) === "0") end -= 1;
  return digits.slice(0, end);
}

/** One text for one number: the digits without zeros at either end, and the power of ten of the last one. */
function canonical(text: string): string {
  const [, sign = "", whole = "", fraction = "", exponent = "0"] = NUMBER.exec(text) ?? [];
  const digits = (whole + fraction).replace(/^0+/u, "");
  const kept = withoutLastZeros(digits);
  return kept === "" ? "0" : `${sign}${kept}e${String(Number(exponent) - fraction.length + digits.length - kept.length)}`;
}

/** Whether JavaScript holds the very number that is written. A number that it would round has a second value. */
function isExact(text: string): boolean {
  const value = Number(text);
  return canonical(text) === canonical(String(value)) && (!Number.isInteger(value) || Number.isSafeInteger(value));
}

/** The one way to write a number: digits without a zero in front, and a fraction. */
const isNumber = (text: string): boolean => /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(text) && !/^-[0.]+$/u.test(text);

/** Words and digits without quotes that readers of YAML 1.1 and 1.2 take for different things, or for the same thing in a second form. */
const TWO_WAYS = [
  /^(?:y|n|yes|no|on|off|true|false|null|~)$/iu, // `true` and `false` themselves are taken before
  /^[-+]?0[xob][\da-f_]+$/iu, /^[-+]?(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:e[-+]?\d+)?$/iu, /^[-+]?\.(?:inf|nan)$/iu,
  /^[-+]?\d[\d_]*(?::[0-5]?\d)+(?:\.[\d_]*)?$/u, /^\d{4}-\d{1,2}-\d{1,2}(?:(?:[Tt]|[ \t]+)\d{1,2}:\d{2}:\d{2}(?:\.\d*)?(?:[ \t]*(?:Z|[-+]\d{1,2}(?::?\d{2})?))?)?$/u, /^(?:=|<<)$/u,
];

/** A text without quotes that has two meanings. */
export class TwoWays {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
}

const own = (name: string, resolve: (text: string) => boolean, construct: (text: string) => unknown): Type =>
  new Type(name, { kind: "scalar", resolve: (text) => resolve(String(text ?? "")), construct: (text) => construct(String(text ?? "")) });

/** YAML in which a text without quotes has one meaning, or none. */
const schema = FAILSAFE_SCHEMA.extend({ implicit: [
  own("nothing", (text) => text === "", () => null),
  own("boolean", (text) => text === "true" || text === "false", (text) => text === "true"),
  own("number", (text) => isNumber(text) && isExact(text), Number),
  own("two ways", (text) => TWO_WAYS.some((form) => form.test(text)), (text) => new TwoWays(text)),
] });
/** How the YAML reader is called. It may open one level more than once, so its own limit only keeps the stack safe: `inspectValues` counts the levels. */
export const ONE_WAY = { schema, maxDepth: 256 };
