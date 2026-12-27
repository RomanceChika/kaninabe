// The entry `@kaninabe/runtime/actor` (interface book, section 22): who acts, and which roles that person holds.
import type { ActorPolicy, GuardValue, PlanSet, RowCondition, RunPlan, SystemEntry } from "@kaninabe/contract/plan";
import type { ActorRowReader, SessionReader } from "../ports/index.ts";
import { makeActor, resolved, shapeOf, uuidOf } from "./identity.ts";

export type Assurance = "single" | "multi";
export type Claims = Readonly<Record<string, GuardValue>>;
export type ActorShape =
  | { readonly kind: "anonymous" }
  | { readonly kind: "human"; readonly id: string; readonly claims: Claims | null; readonly assurance: Assurance }
  | { readonly kind: "system"; readonly entry: SystemEntry; readonly onBehalfOf: string | null };

declare const actorBrand: unique symbol;
export type Actor = ActorShape & { readonly [actorBrand]: true };
export type ResolvedRoles = { readonly roles: readonly string[] } & { readonly __resolved: never };
/** Opaque. `JSON.stringify` gives `{}`. */
export type WireIdentity = { readonly __wire: never };

/** An entry by a name of the spec. `constructor` is such a name, so what an object inherits is no entry. */
const own = <T>(table: Readonly<Record<string, T>>, name: string): T | undefined => (Object.hasOwn(table, name) ? table[name] : undefined);

/** The fields that the policy names, and no other. A field that is left out would look like a role that is not held. */
const claimsOf = (row: Claims | null, { sessionFields }: ActorPolicy): Claims | null => {
  if (row === null) return null;
  if (typeof row !== "object" || Array.isArray(row)) throw new Error("the row of the actor is not a row");
  return Object.fromEntries(
    sessionFields.map((field): readonly [string, GuardValue] => {
      const value = own(row, field);
      if (value === undefined) throw new Error(`the row of the actor came without ${field}`);
      return [field, value];
    }),
  );
};

/** The only source of a human `Actor` outside tests. A provider or a database that does not answer is an error, and never an anonymous visitor. */
export function createActorResolver(d: { readonly session: SessionReader; readonly row: ActorRowReader; readonly policy: ActorPolicy }): { resolve(): Promise<Actor> } {
  return {
    resolve: async () => {
      const { userId, assurance } = await d.session.read();
      if (userId === null) return makeActor({ kind: "anonymous" });
      const id = uuidOf(userId, "the id of the session");
      return makeActor({ kind: "human", id, claims: claimsOf(await d.row.claimsOf(id, d.policy), d.policy), assurance });
    },
  };
}

const meets = (claims: Claims, { field, values }: RowCondition): boolean => {
  const value = own(claims, field);
  return values === undefined ? value === true : typeof value === "string" && values.includes(value);
};

/** The roles whose own ground holds on the row of the actor. */
const grounded = (claims: Claims, { claims: grounds, authenticated }: PlanSet["roles"]): string[] => {
  const byClaim = grounds.filter(({ condition }) => meets(claims, condition)).map(({ role }) => role);
  if (authenticated === null) return byClaim;
  const { role, condition } = authenticated;
  return condition === null || meets(claims, condition) ? [...byClaim, role] : byClaim;
};

/** A role without gates has an empty list. A role that is left out would look like one that everybody passes. */
const gatesOf = ({ gates }: PlanSet["roles"], role: string): readonly RowCondition[] => {
  const found = own(gates, role);
  if (found === undefined) throw new Error(`the plan does not say which gates the role ${role} has`);
  return found;
};

const needsTheRow = ({ steps }: RunPlan): boolean => steps.some(({ roleFacts, claimFacts }) => roleFacts.length + claimFacts.length > 0);

/** The roles of an actor, from what was known when the actor was made. Nobody without a row holds a role, and a role is held only when all its gates hold. */
export function rolesOf(set: Pick<PlanSet, "roles">, actor: Actor, subject?: { readonly operation: RunPlan; readonly row: Readonly<Record<string, GuardValue>> | null }): ResolvedRoles {
  const known = shapeOf(actor);
  if (subject !== undefined && needsTheRow(subject.operation)) throw new Error("a role that depends on the row of the target is not built yet");
  if (known.kind !== "human" || known.claims === null) return resolved([]);
  const { claims } = known;
  const isOpen = (role: string): boolean => gatesOf(set.roles, role).every((gate) => meets(claims, gate));
  const held = grounded(claims, set.roles).filter(isOpen).flatMap((role) => [role, ...(own(set.roles.implications, role) ?? [])]);
  return resolved([...new Set(held.filter(isOpen))]);
}
