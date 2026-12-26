// The entry `@kaninabe/runtime/engine` (interface book, section 22): pure, table-driven, deny by default.

export type { CreateDecision, DecisionContext, DeleteDecision, FireDecision, Permit, Rejected, WriteDecision } from "./types.ts";
export { canFire, refusedRole } from "./fire.ts";
export { evaluateGuard } from "./guard.ts";
