import { inScope } from "@kaninabe/base/findings";
import type { Scope } from "@kaninabe/base/findings";
import type { QueryPlans } from "@kaninabe/plan";

export { planQueries } from "./plan-queries.ts";

/** The plan of a product without lists. */
export function empty(): QueryPlans {
  return { queries: [] };
}

/** The lists that the scope names. A list needs no other list. */
export function restrict(plan: QueryPlans, scope: Scope): QueryPlans {
  return { queries: plan.queries.filter(({ id }) => inScope(scope, { kind: "query", id })) };
}
