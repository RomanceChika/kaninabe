import type { RoleTables, RowCondition } from "@kaninabe/contract/plan";
import { idOf, recordOf } from "@kaninabe/plan";
import type { ClaimGround, QName, RoleGround, RoleId, RolePlan } from "@kaninabe/plan";
import type { Aggregate, Ref, Role } from "@kaninabe/spec/model";
import { checkHeld } from "./operand.ts";
import type { Name } from "./operand.ts";

/** The id of a role of the spec. Throws for a role that the spec does not declare. */
export type RoleNames = (role: Role) => RoleId;

export const tableOf = (aggregate: Aggregate, name: Name): QName => ({ schema: "base", name: name(aggregate.table, aggregate.origin) });

/** The one aggregate whose rows are the people who act. */
export function actorOf(aggregates: readonly Aggregate[]): Aggregate | null {
  const [actor, second] = aggregates.filter(({ isActor }) => isActor);
  if (second !== undefined) throw new Error("two aggregates hold the actor");
  return actor ?? null;
}

function claimOf(role: Role, actor: Aggregate, name: Name): ClaimGround {
  if (role.claim === null) throw new Error(`the role ${role.id} has no claim`);
  const { aggregate, field, values } = role.claim;
  if (aggregate.target !== actor) throw new Error(`the claim of the role ${role.id} is not on the row of the actor`);
  checkHeld(actor.entity.fields, field.target, "the row of the actor");
  return { g: "claim", actorTable: tableOf(actor, name), field: name(field.target.name, role.origin), values };
}

/** The ground of a role, or a throw. `readSpec` lets through only the roles that this version lowers, so another one is a fault of the compiler and no answer of a plan. */
function groundOf(role: Role, actor: Aggregate | null, name: Name): RoleGround {
  if (role.implies.length > 0 || role.binding !== null) throw new Error(`the role ${role.id} implies a role or has a binding, which access does not lower yet`);
  if (actor === null) throw new Error(`the role ${role.id} needs the row of an actor, and no aggregate holds the actor`);
  switch (role.kind) {
    case "global":
      return claimOf(role, actor, name);
    case "authenticated_default":
      if (role.claim !== null) throw new Error(`the role ${role.id} is held by everybody with a row and has a claim, which access does not lower yet`);
      if (actor.entity.fields.some(({ type }) => type.kind === "state")) throw new Error(`the role ${role.id} is held by everybody with a row, and the row of the actor has states: a condition on the state is not lowered yet`);
      return { g: "actor_row", actorTable: tableOf(actor, name), claim: null };
    default:
      throw new Error(`the role ${role.id} is of the kind ${JSON.stringify(role.kind)}, which access does not lower yet`);
  }
}

export function rolesOf(roles: readonly Role[], actor: Aggregate | null, name: Name): readonly RolePlan[] {
  return roles.map((role) => ({ id: idOf("role", role.id), ground: groundOf(role, actor, name), gates: [] }));
}

/** A rule names the role itself. One with the same id and another ground is another role. */
export const namesOf = (roles: readonly Role[]): RoleNames => (role) => {
  checkHeld(roles, role, "the list of the roles");
  return idOf("role", role.id);
};

/** The roles that one rule names. A role that stands twice says nothing more, so it is a fault and is not dropped. */
export function rolesIn(by: readonly Ref<Role>[], names: RoleNames, rule: string): readonly RoleId[] {
  const ids = by.map(({ target }) => names(target));
  if (new Set(ids).size !== ids.length) throw new Error(`the rule ${rule} names one role twice`);
  return ids;
}

/** Without `implies`, a role holds itself and no other. */
export const closureOf = (plans: readonly RolePlan[]): Readonly<Record<RoleId, readonly RoleId[]>> => recordOf(plans.map(({ id }) => [id, [id]] as const));

const conditionOf = ({ field, values }: ClaimGround): RowCondition => (values === null ? { field } : { field, values });

/** What the runtime reads. Every role stands in `gates`, also one without a gate: the runtime stops at a role that is left out. */
export function roleTablesOf(plans: readonly RolePlan[]): RoleTables {
  const [byRow, second] = plans.filter(({ ground }) => ground.g === "actor_row");
  if (second !== undefined) throw new Error("two roles are held by everybody with a row of the actor");
  return {
    implications: closureOf(plans),
    gates: recordOf(plans.map(({ id }) => [id, []] as const)),
    authenticated: byRow === undefined ? null : { role: byRow.id, condition: null },
    claims: plans.flatMap(({ id, ground }) => (ground.g === "claim" ? [{ role: id, condition: conditionOf(ground) }] : [])),
  };
}
