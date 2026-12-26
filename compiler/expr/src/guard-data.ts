import type { GuardData, GuardValueKind } from "@kaninabe/contract/plan";
import { POSITIONS } from "./positions.ts";
import type { Expr, Literal, Node, TypedPath, ValueKind } from "./types.ts";

const literalValue = (literal: Literal): string | number => (literal.kind === "decimal" ? literal.text : literal.value);
const asOf = (kinds: readonly ValueKind[], literals: readonly Literal[]): { readonly as?: GuardValueKind } => {
  if (kinds.includes("decimal") || literals.some(({ kind }) => kind === "decimal")) return { as: "decimal" };
  return kinds.includes("datetime") ? { as: "datetime" } : {};
};
/** In a decimal node every literal is decimal text, also one written without a fraction. */
const written = (literal: Literal, as: GuardValueKind | undefined): string | number => (as === "decimal" ? String(literalValue(literal)) : literalValue(literal));

const lower = <R>(node: Node<TypedPath<R>>): GuardData => {
  switch (node.kind) {
    case "and":
    case "or":
      return { kind: node.kind, left: lower(node.left), right: lower(node.right) };
    case "not":
      return { kind: "not", operand: lower(node.operand) };
    case "contains":
      return { kind: "contains", path: node.path.key, ref: node.ref.key };
    case "null":
      throw new Error("toGuardData: a null test has no run-time form");
    case "in": {
      const marked = asOf([node.path.type.kind], node.values);
      return { kind: "in", path: node.path.key, values: node.values.map((value) => written(value, marked.as)), ...marked };
    }
    case "compare": {
      const { path, op, rhs } = node;
      if (rhs.kind === "path") return { kind: "compare", path: path.key, op, rhs: { kind: "path", path: rhs.path.key }, ...asOf([path.type.kind, rhs.path.type.kind], []) };
      const marked = asOf([path.type.kind], [rhs]);
      return { kind: "compare", path: path.key, op, rhs: { kind: "literal", value: written(rhs, marked.as) }, ...marked };
    }
  }
};

export function toGuardData<R>(expr: Expr<R>): GuardData {
  if (!POSITIONS[expr.position].runtime) throw new Error(`toGuardData: an expression at \`${expr.position}\` is never evaluated at run time`);
  return lower(expr.ast);
}
