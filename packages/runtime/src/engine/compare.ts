import type { GuardData, GuardValueKind } from "@kaninabe/contract/plan";
import { instantOf } from "./instant.ts";
import type { Truth } from "./truth.ts";

export type Op = Extract<GuardData, { kind: "compare" }>["op"];

/** A value that the env or a literal holds; `null` is no value. */
export type Scalar = string | number | boolean;

/** What each operator says of the order of two values: below 0, 0 or above 0. */
const HOLDS: Readonly<Record<Op, (order: number) => boolean>> = {
  "==": (order) => order === 0,
  "!=": (order) => order !== 0,
  "<": (order) => order < 0,
  "<=": (order) => order <= 0,
  ">": (order) => order > 0,
  ">=": (order) => order >= 0,
};
export const isOp = (op: string): op is Op => Object.hasOwn(HOLDS, op);

const pointsOf = (text: string): readonly number[] => Array.from(text, (point) => point.codePointAt(0) ?? 0);

/** The order of two texts by code point, which is the order of their UTF-8 bytes and so that of `collate "C"`. `<` alone would order by code unit. */
const textOrder = (left: string, right: string): number => {
  const others = pointsOf(right);
  const differs = pointsOf(left).map((point, at) => point - (others[at] ?? -1)).find((difference) => difference !== 0);
  return differs ?? left.length - right.length;
};

const instantOrder = (left: string, right: string): number | undefined => {
  const [a, b] = [instantOf(left), instantOf(right)];
  if (a === null || b === null) return undefined;
  return a === b ? 0 : a < b ? -1 : 1;
};

/** Two values that are equal (0) or not (1), and have no order. */
const sameness = (op: Op, left: Scalar, right: Scalar): number | undefined => {
  if (op !== "==" && op !== "!=") return undefined;
  return left === right ? 0 : 1;
};

/** A literal as the value beside it needs it. The plan has no boolean literal: it writes the words `true` and `false` as texts. */
export const literalBeside = (value: Scalar, literal: string | number): Scalar => {
  if (typeof value !== "boolean") return literal;
  return literal === "true" || literal === "false" ? literal === "true" : literal;
};

/** The order of two values of the kind that `as` names; undefined when they have none, as two values of different types do. */
const orderOf = (as: GuardValueKind | undefined, op: Op, left: Scalar, right: Scalar): number | undefined => {
  if (as === "decimal") return undefined;
  if (typeof left === "string" && typeof right === "string") return as === "datetime" ? instantOrder(left, right) : textOrder(left, right);
  if (as === "datetime") return undefined;
  if (typeof left === "boolean" && typeof right === "boolean") return sameness(op, left, right);
  // Beyond the safe integers a number may stand for another one than the database holds.
  return Number.isSafeInteger(left) && Number.isSafeInteger(right) ? Number(left) - Number(right) : undefined;
};

/** Compares two values by the kind that `as` names. `decimal` is not compared yet, so it is always unknown. */
export const compareValues = (as: GuardValueKind | undefined, op: Op, left: Scalar, right: Scalar): Truth => {
  const order = orderOf(as, op, left, right);
  return order === undefined ? "unknown" : HOLDS[op](order);
};
