// Internal to the runtime: the entries `./actor/wire` and `./actor/forge` hand out one half each. The seal is a private field,
// so an object that looks the same, a copy, a proxy, a clone and an object of a subclass have none.
import { assuranceOf, shapeOf, uuidOf } from "./identity.ts";
import type { Actor, Assurance, WireIdentity } from "./index.ts";
import type { OpenedIdentity } from "./wire/index.ts";

/** Only `seal` has it, so `identity.constructor` and `Reflect.construct` make nothing. */
const proof = Symbol("seal");

/** The one way to the private fields. The static block of the class sets it, so that no property of the class leads to it. */
let read = (_identity: object): OpenedIdentity | undefined => undefined;

class Sealed implements WireIdentity {
  declare readonly __wire: never;
  readonly #actorId: string | null;
  readonly #assurance: Assurance | null;

  constructor(given: symbol, { actorId, assurance }: OpenedIdentity) {
    if (given !== proof) throw new Error("only the runtime seals an identity");
    this.#actorId = actorId;
    this.#assurance = assurance;
    Object.freeze(this);
  }

  static {
    read = (identity) => (#actorId in identity ? Object.freeze({ actorId: identity.#actorId, assurance: identity.#assurance }) : undefined);
  }
}
Object.freeze(Sealed.prototype);
Object.freeze(Sealed);

/** Every field is read once. A person has an id and an assurance, and nobody else has either. */
export function seal(opened: OpenedIdentity): WireIdentity {
  const { actorId, assurance } = opened;
  if (actorId === null && assurance === null) return new Sealed(proof, { actorId, assurance });
  return new Sealed(proof, { actorId: uuidOf(actorId, "the id of the actor"), assurance: assuranceOf(assurance) });
}

/** Throws for everything that `seal` did not make. */
export function open(identity: WireIdentity): OpenedIdentity {
  const opened = Object(identity) === identity ? read(identity) : undefined;
  if (opened === undefined) throw new Error("not an identity that the runtime sealed");
  return opened;
}

/** Who travels to the database, from what was known when the actor was made. Whoever is not a person travels as nobody: the person a system entry acts for never becomes the actor. */
export function identityOf(actor: Actor): WireIdentity {
  const known = shapeOf(actor);
  return known.kind === "human" ? seal({ actorId: known.id, assurance: known.assurance }) : seal({ actorId: null, assurance: null });
}
