import type { EngineReason, MachineTable, Stage, TransitionDef } from "@kaninabe/contract/plan";
import { evaluateGuard } from "./guard.ts";
import type { DecisionContext, FireDecision, Permit, Rejected } from "./types.ts";

const refuse = (reason: EngineReason, stage: Stage, detail: Rejected["detail"]): Rejected => ({ allowed: false, reason, stage, detail });

// The one place that makes a permit. No value of type `never` exists and the lint rules refuse a type assertion,
// so the empty object comes from `JSON.parse`, whose type is `any`.
const mint = (): Permit => JSON.parse("{}");

const allow = (transition: TransitionDef): FireDecision => ({ allowed: true, transition, permit: mint() });

const invalidFrom = (rows: readonly TransitionDef[]): Rejected => {
  const expectedFrom = [...new Set(rows.flatMap((row) => row.from))];
  const text = rows.find((row) => row.otherwiseForbidden !== undefined)?.otherwiseForbidden;
  return refuse("invalid_from", "state", text === undefined ? { expectedFrom } : { expectedFrom, otherwiseForbidden: text });
};

const byGuard = (row: TransitionDef, env: DecisionContext["env"]): FireDecision => {
  if (row.guard === undefined) return allow(row);
  const result = evaluateGuard(row.guard, env);
  if (result.value === "true") return allow(row);
  const source = row.guardSource === undefined ? {} : { guardSource: row.guardSource };
  if (result.value === "false") return refuse("guard_unsatisfied", "guard", source);
  return refuse("guard_unknown", "guard", { ...source, unresolvedPaths: result.unresolvedPaths });
};

/** The refusal of someone who may fire `event` from no state at all. It is asked before anything about the row, so its answer tells nothing about the row. */
export function refusedRole(table: MachineTable, event: string, actorRoles: readonly string[]): Rejected | null {
  const rows = table.transitions.filter((row) => row.event === event);
  if (rows.length === 0) return refuse("unknown_event", "state", {});
  const allowedRoles = [...new Set(rows.flatMap((row) => row.by))];
  return allowedRoles.some((role) => actorRoles.includes(role)) ? null : refuse("role_forbidden", "role", { allowedRoles });
}

/** Decides whether `event` may fire. The first failure of event, role, state and guard is the reason. */
export function canFire(table: MachineTable, event: string, ctx: DecisionContext & { readonly state: string }): FireDecision {
  const refused = refusedRole(table, event, ctx.actorRoles);
  if (refused !== null) return refused;
  const rows = table.transitions.filter((row) => row.event === event);
  const row = rows.find((candidate) => candidate.from.includes(ctx.state));
  if (row === undefined) return invalidFrom(rows);
  if (!row.by.some((role) => ctx.actorRoles.includes(role))) return refuse("role_forbidden", "role", { allowedRoles: row.by });
  return byGuard(row, ctx.env);
}
