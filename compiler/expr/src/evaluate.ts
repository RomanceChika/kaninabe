import { instantOf } from "./instant.ts";
import { scaledOf } from "./numbers.ts";
import type { CompareOp, Expr, Literal, Node, PathType, Truth, TypedPath, Valuation, Value, ValueKind } from "./types.ts";

const DENIED = { true: "false", false: "true", unknown: "unknown" } as const satisfies Record<Truth, Truth>;
const and = (a: Truth, b: Truth): Truth => {
  if (a === "false" || b === "false") return "false";
  return a === "true" && b === "true" ? "true" : "unknown";
};
const or = (a: Truth, b: Truth): Truth => DENIED[and(DENIED[a], DENIED[b])];

/** What a value is ranked by: a number (scaled to the last digit of a decimal), an instant and a truth value as a bigint, the rest as text. Null decides nothing. */
type Ranked = bigint | string | null;
type Rule = Pick<PathType<unknown>, "kind" | "values">;
const REF: Rule = { kind: "ref" };
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;

/** The rank of a text that is a value of the kind. */
const rankedText = ({ kind, values = [] }: Rule, text: string): Ranked => {
  const when = (holds: () => boolean): Ranked => (holds() ? text : null);
  switch (kind) {
    case "decimal":
      return scaledOf(text);
    case "datetime":
      return instantOf(text);
    case "date":
      // Midnight of the day is an instant exactly when the text is a day of the calendar.
      return when(() => instantOf(`${text}T00:00:00Z`) !== null);
    case "text":
      return when(() => !/[\p{Surrogate}\0]/u.test(text));
    case "enum":
      return when(() => values.includes(text));
    case "ref":
      return when(() => UUID.test(text));
    default:
      return null;
  }
};
/** The rank of a value by the kind of its own path; null when it is missing or is no value of that kind. */
const rankedValue = (rule: Rule, value: Value): Ranked => {
  if (typeof value === "string") return rankedText(rule, value);
  if (typeof value === "boolean") return rule.kind === "boolean" ? BigInt(value) : null;
  return typeof value === "number" && Number.isSafeInteger(value) && (rule.kind === "integer" || rule.kind === "decimal") ? scaledOf(String(value)) : null;
};
/** The rank of a literal, whose form was judged when the expression was typed. */
const rankedLiteral = (literal: Literal, kind: ValueKind): Ranked => {
  if (literal.kind === "decimal") return scaledOf(literal.text);
  if (literal.kind === "number") return scaledOf(String(literal.value));
  return kind === "boolean" ? BigInt(literal.value === "true") : literal.value;
};

/** By code points, which is the order of the bytes of UTF-8 and so of the collation "C" of PostgreSQL. The order of JavaScript puts U+10000 before U+E000. */
const compareText = (a: string, b: string): number => {
  const [left, right] = [Array.from(a), Array.from(b)];
  const at = left.findIndex((char, index) => char !== right[index]);
  return at === -1 ? left.length - right.length : (left[at]?.codePointAt(0) ?? -1) - (right[at]?.codePointAt(0) ?? -1);
};
const orderOf = (a: Ranked, b: Ranked): number | null => {
  if (typeof a === "string" && typeof b === "string") return compareText(a, b);
  return typeof a === "bigint" && typeof b === "bigint" ? Number(a > b) - Number(a < b) : null;
};

const HOLDS: { readonly [K in CompareOp]: (order: number) => boolean } = {
  "==": (order) => order === 0,
  "!=": (order) => order !== 0,
  "<": (order) => order < 0,
  "<=": (order) => order <= 0,
  ">": (order) => order > 0,
  ">=": (order) => order >= 0,
};
const compare = (op: CompareOp, a: Ranked, b: Ranked): Truth => {
  const order = orderOf(a, b);
  if (order === null) return "unknown";
  return HOLDS[op](order) ? "true" : "false";
};

const contains = (set: Value, ref: Value): Truth => {
  if (!Array.isArray(set) || ![...set, ref].every((id) => rankedValue(REF, id) !== null)) return "unknown";
  return set.some((id) => id === ref) ? "true" : "false";
};

const decide = <R>(node: Node<TypedPath<R>>, read: Valuation): Truth => {
  const valueAt = ({ key, type }: TypedPath<R>): Ranked => rankedValue(type, read(key));
  switch (node.kind) {
    case "and":
      return and(decide(node.left, read), decide(node.right, read));
    case "or":
      return or(decide(node.left, read), decide(node.right, read));
    case "not":
      return DENIED[decide(node.operand, read)];
    case "null":
      return (read(node.path.key) ?? null) === null ? "true" : "false";
    case "contains":
      return contains(read(node.path.key), read(node.ref.key));
    case "in": {
      const at = valueAt(node.path);
      const found = node.values.map((value) => compare("==", at, rankedLiteral(value, node.path.type.kind)));
      // The parser refuses an empty list. One that was made by hand decides nothing, so that a `not` around it does not grant either.
      return found.length === 0 ? "unknown" : found.reduce(or);
    }
    case "compare":
      return compare(node.op, valueAt(node.path), node.rhs.kind === "path" ? valueAt(node.rhs.path) : rankedLiteral(node.rhs, node.path.type.kind));
  }
};

/** The reference meaning of an expression, in the three-valued logic of Kleene. */
export function evaluate<R>(expr: Expr<R>, valuation: Valuation): Truth {
  return decide(expr.ast, valuation);
}
/** Unknown is false: once, at the top. */
export function holds<R>(expr: Expr<R>, valuation: Valuation): boolean {
  return evaluate(expr, valuation) === "true";
}
