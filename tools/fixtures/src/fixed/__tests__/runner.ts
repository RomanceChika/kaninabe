import { isDeepStrictEqual } from "node:util";

/** A fixed case: every field is written by hand, and `expected` is compared whole. Values are JSON. */
export interface FixedCase<Spec, World, Request> {
  readonly id: string;
  readonly spec: Spec;
  readonly world: World;
  readonly request: Request;
  readonly expected: unknown;
}

export interface Subject<Spec, World, Request> {
  decide(spec: Spec, world: World, request: Request): unknown;
}

export interface CaseResult {
  readonly id: string;
  readonly pass: boolean;
}

/** Calls the port once per case, in the order of the cases, and compares its whole answer with `expected`. */
export const runCases = <Spec, World, Request>(
  port: Subject<Spec, World, Request>,
  cases: readonly FixedCase<Spec, World, Request>[],
): CaseResult[] =>
  cases.map((fixed) => ({ id: fixed.id, pass: isDeepStrictEqual(port.decide(fixed.spec, fixed.world, fixed.request), fixed.expected) }));
