import type { Expr, Node, TypedPath } from "./types.ts";

/** The only tree rewriter other modules may use. Paths are visited in the order in which they are written. */
export function mapPaths<P, Q>(ast: Node<P>, f: (path: P) => Q): Node<Q> {
  switch (ast.kind) {
    case "and":
    case "or":
      return { kind: ast.kind, left: mapPaths(ast.left, f), right: mapPaths(ast.right, f) };
    case "not":
      return { kind: "not", operand: mapPaths(ast.operand, f) };
    case "compare":
      return { ...ast, path: f(ast.path), rhs: ast.rhs.kind === "path" ? { kind: "path", path: f(ast.rhs.path) } : ast.rhs };
    case "in":
    case "null":
      return { ...ast, path: f(ast.path) };
    case "contains":
      return { ...ast, path: f(ast.path), ref: f(ast.ref) };
  }
}

export function pathsOf<R>(expr: Expr<R>): readonly TypedPath<R>[] {
  const found: TypedPath<R>[] = [];
  mapPaths(expr.ast, (path) => found.push(path));
  return found;
}
