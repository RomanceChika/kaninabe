// The entry `@kaninabe/runtime/ports` (interface book, section 22): what the core asks of the outside. Adapters implement it. Types only.
import type { ActorPolicy, GuardValue } from "@kaninabe/contract/plan";
import type { Assurance, WireIdentity } from "../actor/index.ts";

export interface Clock {
  now(): Date;
}

export type FactScalar = string | number | boolean | null;

/** `null` means not visible, and is never reported as "not found". Every date-time comes in UTC. */
export interface FactReader {
  readFields(view: string, id: string, fields: readonly string[]): Promise<Readonly<Record<string, FactScalar>> | null>;
}

export type Json = string | number | boolean | null | readonly Json[] | { [k: string]: Json };
export type RpcReturn = Json;

export interface DbFailure {
  readonly sqlstate: string;
  readonly message: string;
  readonly detail: string | null;
  readonly hint: string | null;
}

export type CommitOutcome<R> =
  | { readonly outcome: "committed"; readonly value: R; readonly effects: readonly string[] | null }
  | { readonly outcome: "refused"; readonly failure: DbFailure }
  | { readonly outcome: "transport_failed"; readonly commit: "not_committed" | "unknown" }
  | { readonly outcome: "unknown_failure"; readonly commit: "not_committed" | "unknown"; readonly sqlstate: string | null };

export interface RpcCallOptions {
  readonly tracksEffects?: boolean;
}

/** `identity` is null only for a function that declares no identity. */
export interface RpcCaller {
  call(rpc: string, args: Readonly<Record<string, unknown>>, identity: WireIdentity | null, options?: RpcCallOptions): Promise<CommitOutcome<RpcReturn>>;
}

/** Calls the function of a list as the person of `identity`, never as a privileged role: the policies of the tables decide which rows there are. */
export interface ListCaller {
  list(rpc: string, after: readonly string[] | null, identity: WireIdentity): Promise<CommitOutcome<Json>>;
}

/** Throws when the provider does not answer. A silent provider is not an anonymous visitor. */
export interface SessionReader {
  read(): Promise<{ readonly userId: string | null; readonly assurance: Assurance; readonly profile: unknown }>;
}

/** `null` means that the person has no row, or that the row is erased. */
export interface ActorRowReader {
  claimsOf(userId: string, policy: ActorPolicy): Promise<Readonly<Record<string, GuardValue>> | null>;
}
