import { toCanonicalJson } from "@kaninabe/base/findings";
import { mapPaths, pathsOf } from "@kaninabe/expr";
import type { Expr, TypedPath } from "@kaninabe/expr";
import type { Cond, Operand } from "./types.ts";

/** A table by names of the spec. It inherits no name, so `constructor` is a name like any other, and a second entry of one name is a fault of the caller, never the last word. */
export function recordOf<T>(entries: Iterable<readonly [string, T]>): Readonly<Record<string, T>> {
  const out: Record<string, T> = Object.create(null);
  for (const [name, value] of entries) {
    if (Object.hasOwn(out, name)) throw new Error(`${JSON.stringify(name)} is written twice`);
    out[name] = value;
  }
  return out;
}

/** The entries with each path once. A path may stand in many places of an expression. That it then means two things is a fault of the caller. */
const oncePerPath = <T>(entries: readonly (readonly [string, T])[]): Map<string, T> => {
  const found = new Map<string, T>();
  for (const [key, value] of entries) {
    const before = found.get(key);
    if (before !== undefined && toCanonicalJson(before) !== toCanonicalJson(value)) throw new Error(`the path ${key} means two things in one expression`);
    found.set(key, value);
  }
  return found;
};

/** The expression without its Spec nodes: every path becomes a key of `bind`. */
export function condOf<R>(expr: Expr<R>, operandOf: (path: TypedPath<R>) => Operand): Cond {
  const paths = pathsOf(expr);
  return {
    ast: mapPaths(expr.ast, ({ key }) => key),
    bind: recordOf(oncePerPath(paths.map((path) => [path.key, operandOf(path)] as const))),
    kinds: recordOf(oncePerPath(paths.map(({ key, type }) => [key, type.kind] as const))),
    source: expr.source,
  };
}
