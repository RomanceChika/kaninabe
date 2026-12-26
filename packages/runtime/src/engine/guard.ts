import type { GuardData, GuardEnv } from "@kaninabe/contract/plan";
import { compareValues, isOp, literalBeside, type Scalar } from "./compare.ts";
import { and, not, or, type Truth } from "./truth.ts";

type Compare = Extract<GuardData, { kind: "compare" }>;

/** What one walk over a guard collects. */
interface Walk {
  readonly env: GuardEnv;
  /** The env keys that the known nodes read, in the order of the guard. */
  readonly keys: Set<string>;
  /** Whether a node was met that this version does not know. */
  foreign: boolean;
}

/** An own property of the env; `null` and inherited names are no value. */
const lookup = (env: GuardEnv, key: string): Scalar | undefined => (Object.hasOwn(env, key) ? (env[key] ?? undefined) : undefined);

const read = (walk: Walk, key: string): Scalar | undefined => {
  walk.keys.add(key);
  return lookup(walk.env, key);
};

const compare = (node: Compare, walk: Walk): Truth => {
  const left = read(walk, node.path);
  const right = node.rhs.kind === "literal" ? node.rhs.value : read(walk, node.rhs.path);
  if (left === undefined || right === undefined) return "unknown";
  return compareValues(node.as, node.op, left, node.rhs.kind === "literal" ? literalBeside(left, node.rhs.value) : right);
};

/** `==` with each candidate, joined by `or`. No candidate at all is unknown and not false, because `not` would turn a false into a yes. */
const member = (node: Extract<GuardData, { kind: "in" }>, walk: Walk): Truth => {
  const value = read(walk, node.path);
  if (value === undefined || node.values.length === 0) return "unknown";
  return node.values.map((candidate) => compareValues(node.as, "==", value, literalBeside(value, candidate))).reduce(or);
};

const contains = (node: Extract<GuardData, { kind: "contains" }>, walk: Walk): Truth => {
  const value = read(walk, `${node.path} contains ${node.ref}`);
  return typeof value === "boolean" ? value : "unknown";
};

const knownAs = (node: GuardData): boolean => !("as" in node) || node.as === undefined || node.as === "decimal" || node.as === "datetime";
const knownCompare = (node: Compare): boolean => isOp(node.op) && (node.rhs.kind === "literal" || node.rhs.kind === "path");

const foreign = (walk: Walk): Truth => {
  walk.foreign = true;
  return "unknown";
};

// Both sides of `and` and `or` are always visited, so that the walk meets every key and every unknown node.
const visit = (node: GuardData, walk: Walk): Truth => {
  if (!knownAs(node)) return foreign(walk);
  switch (node.kind) {
    case "and":
      return and(visit(node.left, walk), visit(node.right, walk));
    case "or":
      return or(visit(node.left, walk), visit(node.right, walk));
    case "not":
      return not(visit(node.operand, walk));
    case "compare":
      return knownCompare(node) ? compare(node, walk) : foreign(walk);
    case "in":
      return member(node, walk);
    case "contains":
      return contains(node, walk);
    default:
      return foreign(walk);
  }
};

/** Evaluates a guard by the three-valued logic of Kleene. A node that this version does not know makes the whole guard unknown. */
export function evaluateGuard(
  guard: GuardData,
  env: GuardEnv,
): { readonly value: "true" } | { readonly value: "false" } | { readonly value: "unknown"; readonly unresolvedPaths: readonly string[] } {
  const walk: Walk = { env, keys: new Set(), foreign: false };
  const truth = visit(guard, walk);
  if (walk.foreign || truth === "unknown") return { value: "unknown", unresolvedPaths: [...walk.keys].filter((key) => lookup(env, key) === undefined) };
  return { value: truth ? "true" : "false" };
}
