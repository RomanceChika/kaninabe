// The entry `@kaninabe/runtime/actor/forge` (interface book, section 22), for tests only: an actor without a session.
// A set of roles is not forged here: a test gets one through `rolesOf`, as the executor does.
import type { GuardValue, SystemEntry } from "@kaninabe/contract/plan";
import { makeActor } from "../identity.ts";
import type { Actor, Assurance, WireIdentity } from "../index.ts";
import { seal } from "../seal.ts";
import type { OpenedIdentity } from "../wire/index.ts";

export const forgeActor: {
  human(id: string, claims: Record<string, GuardValue> | null, assurance?: Assurance): Actor;
  anonymous(): Actor;
  system(entry: SystemEntry, onBehalfOf?: string): Actor;
} = {
  human: (id, claims, assurance = "single") => makeActor({ kind: "human", id, claims, assurance }),
  anonymous: () => makeActor({ kind: "anonymous" }),
  system: (entry, onBehalfOf) => makeActor({ kind: "system", entry, onBehalfOf: onBehalfOf ?? null }),
};

export function sealIdentity(opened: OpenedIdentity): WireIdentity {
  return seal(opened);
}
