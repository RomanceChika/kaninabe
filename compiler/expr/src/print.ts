import type { Literal, Node } from "./types.ts";

interface Segments {
  readonly segments: readonly string[];
}
const pathText = ({ segments }: Segments): string => segments.join(".");
const literalText = (literal: Literal): string => {
  switch (literal.kind) {
    case "number":
      return String(literal.value);
    case "decimal":
      return literal.text;
    case "symbol":
      return literal.value;
    case "text":
      return `'${literal.value.replaceAll("'", "''")}'`;
  }
};

/** The left side joins a chain of the same word. Every other `and` or `or` inside stands in brackets. */
const side = (node: Node<Segments>, chain?: "and" | "or"): string => ((node.kind === "and" || node.kind === "or") && node.kind !== chain ? `(${printExpr(node)})` : printExpr(node));

export function printExpr(ast: Node<{ readonly segments: readonly string[] }>): string {
  switch (ast.kind) {
    case "and":
    case "or":
      return `${side(ast.left, ast.kind)} ${ast.kind} ${side(ast.right)}`;
    case "not":
      return `not (${printExpr(ast.operand)})`;
    case "compare":
      return `${pathText(ast.path)} ${ast.op} ${ast.rhs.kind === "path" ? pathText(ast.rhs.path) : literalText(ast.rhs)}`;
    case "in":
      return `${pathText(ast.path)} in [${ast.values.map(literalText).join(", ")}]`;
    case "contains":
      return `${pathText(ast.path)} contains ${pathText(ast.ref)}`;
    case "null":
      return `${pathText(ast.path)} is null`;
  }
}
