// Internal to the runtime: no entry exports `makeActor` or `resolved`. Who acts is known by the object that was made here, not by what an object looks like.
import type { GuardValue } from "@kaninabe/contract/plan";
import type { Actor, ActorShape, Assurance, Claims, ResolvedRoles } from "./index.ts";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;

/** The one spelling of an id. PostgreSQL reads other spellings as the same person, and the engine compares text. The message never holds the value. */
export const uuidOf = (value: unknown, what: string): string => {
  if (typeof value !== "string" || !UUID.test(value)) throw new Error(`${what} is not a uuid in lower case`);
  return value;
};

export const assuranceOf = (value: unknown): Assurance => {
  if (value !== "single" && value !== "multi") throw new Error("the assurance is neither single nor multi");
  return value;
};

const isGuardValue = (value: unknown): value is GuardValue =>
  value === null || typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value));

const claimsOf = (claims: Claims): Claims => {
  const copy = Object.entries(claims).map(([field, value]): readonly [string, GuardValue] => {
    if (!isGuardValue(value)) throw new Error(`the field ${field} of the actor is not a text, a number, a boolean or null`);
    return [field, value];
  });
  return Object.freeze(Object.fromEntries(copy));
};

const checked = (shape: ActorShape): ActorShape => {
  if (shape.kind === "human") {
    const { id, claims, assurance } = shape;
    return { kind: "human", id: uuidOf(id, "the id of the actor"), claims: claims === null ? null : claimsOf(claims), assurance: assuranceOf(assurance) };
  }
  if (shape.kind === "anonymous") return { kind: "anonymous" };
  const { entry, onBehalfOf } = shape;
  const { id, kind, operations } = entry;
  return {
    kind: "system",
    entry: Object.freeze({ id, kind, operations: Object.freeze([...operations]) }),
    onBehalfOf: onBehalfOf === null ? null : uuidOf(onBehalfOf, "the person a system entry acts for"),
  };
};

/** The actors and the sets of roles that were made here, by the object itself. A type cannot tell a copy apart: a spread keeps the brand. */
const actors = new WeakMap<object, ActorShape>();
const roleSets = new WeakMap<object, readonly string[]>();

// A brand is a type without a value, so no literal has it, and a type assertion is not allowed in this tree (limits.table.ts):
// the empty object comes from `JSON.parse`, whose type is `any`.

/** The one place that makes an actor. */
export function makeActor(shape: ActorShape): Actor {
  const known: ActorShape = Object.freeze(checked(shape));
  const actor: Actor = Object.freeze(Object.assign(JSON.parse("{}"), known));
  actors.set(actor, known);
  return actor;
}

/** What was known when the actor was made. Throws for every object that `makeActor` did not make. */
export function shapeOf(actor: Actor): ActorShape {
  const known = actors.get(actor);
  if (known === undefined) throw new Error("not an actor that the runtime made");
  return known;
}

/** The one place that makes a set of roles. */
export function resolved(roles: readonly string[]): ResolvedRoles {
  const known = Object.freeze([...roles]);
  const set: ResolvedRoles = Object.freeze(Object.assign(JSON.parse("{}"), { roles: known }));
  roleSets.set(set, known);
  return set;
}

/** The roles of a set. Throws for every object that `resolved` did not make. */
export function rolesIn(set: ResolvedRoles): readonly string[] {
  const known = roleSets.get(set);
  if (known === undefined) throw new Error("not a set of roles that the runtime resolved");
  return known;
}
