import { toGuardData } from "@kaninabe/expr";
import type { PositionName } from "@kaninabe/expr";
import type { GuardData } from "@kaninabe/contract/plan";
import { condOf, idOf } from "@kaninabe/plan";
import type { CondOrConst, LoweredRule, ReadVisibility } from "@kaninabe/plan";
import type { Event, Origin, ReadRule, SpecExpr } from "@kaninabe/spec/model";
import { operandIn } from "./operand.ts";
import type { Name, Rows } from "./operand.ts";
import { rolesIn } from "./roles.ts";
import type { RoleNames } from "./roles.ts";

/** What the rules of one aggregate are read with. */
export interface RuleContext { readonly rows: Rows; readonly roles: RoleNames; readonly name: Name }
interface Condition { readonly when: CondOrConst; readonly guard: GuardData | null }

/** The condition for SQL and the one for run time come from the same expression. `null` says that the document wrote "no condition". */
function conditionOf(expr: SpecExpr | null, position: PositionName, at: Origin, { rows, name }: RuleContext): Condition {
  if (expr === null) return { when: { c: "always" }, guard: null };
  if (expr.position !== position) throw new Error(`a condition that was checked as \`${expr.position}\` stands as \`${position}\``);
  return { when: { c: "cond", cond: condOf(expr, ({ type }) => operandIn(rows, type.resolved, name, at)) }, guard: toGuardData(expr) };
}

/** An event has one rule, so the index is always the first. */
export function ruleOf(event: Event, context: RuleContext): LoweredRule {
  return {
    id: idOf("rule", event.id), index: 0, by: rolesIn(event.by, context.roles, event.id), actorBound: [], ...conditionOf(event.guard, "guard", event.origin, context),
    guardSource: event.guard === null ? null : event.guard.source, fields: null, effects: event.effects.map((effect) => idOf("effect", effect)), origin: event.origin,
  };
}

/** What each role sees by one rule. A rule with `scope: none` gives none, and is checked like the others. What this version does not lower stops here: left out, it would show more than the document says. */
export function visibilitiesOf(rule: ReadRule, context: RuleContext): readonly ReadVisibility[] {
  if (rule.filters.length > 0 || rule.hidden.length > 0) throw new Error(`the read rule ${rule.id} has filters or hidden fields, which access does not lower yet`);
  const condition = conditionOf(rule.when, "reads_when", rule.origin, context);
  const by = rolesIn(rule.by, context.roles, rule.id);
  switch (rule.scope) {
    case "none":
      return [];
    case "all":
      return by.map((role) => ({ rule: idOf("rule", rule.id), role, scope: "all", filters: [], ...condition, hidden: [] }));
    default:
      throw new Error(`the read rule ${rule.id} has the scope ${JSON.stringify(rule.scope)}, which access does not lower yet`);
  }
}
