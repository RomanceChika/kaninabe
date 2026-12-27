// The entry `@kaninabe/runtime/refusal` (interface book, section 22): what a failure of the database means to the caller.
import { MISCONFIGURED_CODE, parseEdgeDetail, readRefusal, REFUSAL_KINDS, REFUSALS, refusalKindOfCode, type PlanSet, type RefusalKind, type Stage } from "@kaninabe/contract/plan";
import type { DbFailure } from "../ports/index.ts";

/** What `raise … using errcode = 'check_violation'` gives: only a trigger of the framework writes a detail that reads as an edge. */
const CHECK_VIOLATION = "23514";

const NAME_PART = /[\p{L}\p{M}\p{N}\p{Cs}_$-]/u;

/** Whether `message` holds `name` as a whole name. PostgreSQL quotes the name in a way that depends on the language of the server. */
const holdsName = (message: string, name: string): boolean => {
  if (name === "") return false;
  for (let at = message.indexOf(name); at !== -1; at = message.indexOf(name, at + 1)) {
    if (!NAME_PART.test(message.charAt(at - 1)) && !NAME_PART.test(message.charAt(at + name.length))) return true;
  }
  return false;
};

/** A broken constraint, but for `not_null_violation`: its message names a column, which may be called like a constraint. */
const namesAConstraint = (sqlstate: string): boolean => /^23[0-9A-Z]{3}$/u.test(sqlstate) && sqlstate !== "23502";

/** The one invariant whose constraint the message names. Two of them would be a guess. */
const invariantIn = (message: string, set: Pick<PlanSet, "invariantMessages">): ReturnType<typeof classifyDbFailure> => {
  const [invariant, ...others] = new Set(set.invariantMessages.filter(({ match }) => holdsName(message, match)).map((row) => row.invariant));
  return invariant === undefined || others.length > 0 ? undefined : { kind: "invariant", invariant };
};

/** Undefined: the failure is no refusal of `event`, and the caller reports a system failure. A code of a refusal whose detail or message the framework never writes is such a failure. */
export function classifyDbFailure(f: DbFailure, set: Pick<PlanSet, "invariantMessages">, event: string):
  | { readonly kind: RefusalKind; readonly stage: Stage; readonly word: string | null }
  | { readonly kind: "invariant"; readonly invariant: string; readonly edge?: { readonly trigger: string; readonly count: number } }
  | { readonly kind: "misconfigured" }
  | undefined {
  if (f.sqlstate === MISCONFIGURED_CODE) return f.message === event ? { kind: "misconfigured" } : undefined;
  const kind = refusalKindOfCode(f.sqlstate);
  if (kind !== undefined) return f.message === `${REFUSALS[kind].prefix}${event}` ? readRefusal(f.sqlstate, f.detail) : undefined;
  if (!namesAConstraint(f.sqlstate)) return undefined;
  const edge = f.sqlstate !== CHECK_VIOLATION || f.detail === null ? undefined : parseEdgeDetail(f.detail);
  return edge === undefined || !set.invariantMessages.some(({ invariant }) => invariant === edge.invariantId) ? invariantIn(f.message, set) : { kind: "invariant", invariant: edge.invariantId, edge: { trigger: edge.trigger, count: edge.count } };
}

const SQLSTATE = /^[0-9A-Z]{5}$/u;
/** A wrong value, a broken constraint, a wrong statement or a missing right: the statement failed, so its transaction is undone. */
const UNDONE_CLASSES: readonly string[] = ["22", "23", "42"];
/** `raise exception` without a code, a serialization failure, a deadlock, a lock that was not given, and the codes of the framework. */
const UNDONE_CODES: readonly string[] = ["P0001", "40001", "40P01", "55P03", MISCONFIGURED_CODE, ...REFUSAL_KINDS.map((kind) => REFUSALS[kind].code)];

/** What is known about the write after an error that the server answered to the call of the function itself, not after a lost connection or a time-out. It holds where one call is one transaction. Whatever is not in the two lists may have come during the commit, so it is `unknown`. */
export function commitOfDbError(sqlstate: string): "not_committed" | "unknown" {
  return SQLSTATE.test(sqlstate) && (UNDONE_CLASSES.includes(sqlstate.slice(0, 2)) || UNDONE_CODES.includes(sqlstate)) ? "not_committed" : "unknown";
}
