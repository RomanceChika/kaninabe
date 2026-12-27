import type { Scope } from "@kaninabe/base/findings";
import type { AccessPlan } from "@kaninabe/plan";
import { NO_GRANTS } from "./grants.ts";

export { operandOf } from "./operand.ts";
export { planAccess } from "./plan-access.ts";

/** The plan of a product without roles and without tables. */
export function empty(): AccessPlan {
  return { roles: [], closure: {}, helpers: [], tables: [], grants: NO_GRANTS, roleTables: { implications: {}, gates: {}, authenticated: null, claims: [] } };
}

/** Access is never installed in part, so the scope changes nothing. */
export function restrict(plan: AccessPlan, _scope: Scope): AccessPlan {
  return plan;
}
