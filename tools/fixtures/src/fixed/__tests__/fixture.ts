import type { FixedCase } from "./runner.ts";
import type { Request, Spec, World } from "./toy.ts";
import { makeToy, resolveOtherRole, resolveRole } from "./toy.ts";

export { runCases } from "./runner.ts";

const spec: Spec = { operation: "checkout", roles: [{ id: "member", limit: 3 }, { id: "staff", limit: 10 }] };

/** Two cases written by hand: a member who reaches the limit exactly, and a member who goes one past it. */
export const cases: readonly FixedCase<Spec, World, Request>[] = [
  {
    id: "member-reaches-limit",
    spec,
    world: { held: 2 },
    request: { role: "member", count: 1 },
    expected: { operation: "checkout", result: "allow", reason: "within-limit", remaining: 0 },
  },
  {
    id: "member-goes-past-limit",
    spec,
    world: { held: 2 },
    request: { role: "member", count: 2 },
    expected: { operation: "checkout", result: "deny", reason: "over-limit", remaining: 1 },
  },
];

export const toy = makeToy(resolveRole);

/** The toy with its front stage replaced by one that resolves each role to the other. */
export const planted = makeToy(resolveOtherRole);
