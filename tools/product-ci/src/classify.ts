import { isInside, isNormalRelative, partsOf } from "./paths.ts";
import type { Roots } from "./roots.ts";

/** The five checks, in the order they are named. */
export const CHECKS = ["verify", "fresh", "typecheck", "lint", "unit"] as const;
export type Check = (typeof CHECKS)[number];

export type Classified = { readonly checks: readonly Check[] } | { readonly stop: string };

const SPECS: readonly Check[] = ["verify", "fresh"];
const APP: readonly Check[] = ["typecheck", "lint", "unit"];

/** The checks that one normal relative path needs: fewer than all five only for one of the three shapes. */
const needs = (value: string, roots: ReadonlyMap<string, readonly string[]>): readonly Check[] => {
  if (value === "product.md") return CHECKS;
  const parts = partsOf(value);
  const within = [...roots].filter(([, root]) => isInside(parts, root)).map(([name]) => name);
  if (within.length === 0) return value.endsWith(".md") ? [] : CHECKS;
  if (within.length === 1 && within[0] === "specs") return SPECS;
  if (within.length === 1 && within[0] === "app") return APP;
  return CHECKS;
};

/** The checks that the changed paths need, or why they cannot be named. The roots are the readable roots of `product.md`. */
export const classify = (roots: Roots, paths: readonly string[]): Classified => {
  if (paths.length === 0) return { stop: "the list of changed paths is empty" };
  const bad = paths.findIndex((value) => !isNormalRelative(value));
  if (bad !== -1) return { stop: `path ${bad + 1} is not a normal relative path` };
  const parts = new Map(Object.entries(roots).map(([name, value]) => [name, partsOf(value)]));
  const needed = new Set(paths.flatMap((value) => needs(value, parts)));
  return { checks: CHECKS.filter((check) => needed.has(check)) };
};
