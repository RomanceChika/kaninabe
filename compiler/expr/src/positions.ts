import type { PositionName, PositionRule } from "./types.ts";

/** What an expression may use where it stands, and whether it is ever evaluated at run time. */
export const POSITIONS: { readonly [K in PositionName]: PositionRule } = Object.freeze({
  guard: Object.freeze({ nullTest: false, actorAttributes: true, now: true, runtime: true }),
  when: Object.freeze({ nullTest: false, actorAttributes: true, now: true, runtime: true }),
  reads_when: Object.freeze({ nullTest: false, actorAttributes: false, now: false, runtime: true }),
  binding: Object.freeze({ nullTest: false, actorAttributes: false, now: false, runtime: true }),
  precondition: Object.freeze({ nullTest: false, actorAttributes: true, now: true, runtime: true }),
  query_filter: Object.freeze({ nullTest: false, actorAttributes: true, now: true, runtime: false }),
  index_where: Object.freeze({ nullTest: false, actorAttributes: false, now: false, runtime: false }),
  formal: Object.freeze({ nullTest: true, actorAttributes: false, now: false, runtime: false }),
});
