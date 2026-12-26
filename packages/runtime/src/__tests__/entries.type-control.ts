// Every `control` line below must fail; the code beside it is the diagnostic it fails with. The line after each `twin` marker is the same shape that compiles.
import type { ActorPolicy, FunctionSignature, GuardValue, PlanSet, RefusalKind, RunPlan, Stage, SystemEntry } from "@kaninabe/contract/plan";
import type { Actor, ActorShape, Assurance, Claims, createActorResolver, ResolvedRoles, rolesOf, WireIdentity } from "@kaninabe/runtime/actor";
import type { forgeActor, sealIdentity } from "@kaninabe/runtime/actor/forge";
import type { OpenedIdentity, openIdentity, wireArguments } from "@kaninabe/runtime/actor/wire";
import type { ActorRowReader, Clock, CommitOutcome, DbFailure, FactReader, FactScalar, Json, ListCaller, RpcCaller, RpcCallOptions, RpcReturn, SessionReader } from "@kaninabe/runtime/ports";
import type { classifyDbFailure, commitOfDbError } from "@kaninabe/runtime/refusal";
import type { ActionError, ActionResult, FieldIssue, Result } from "@kaninabe/runtime/result";

declare const actor: Actor;
declare const roles: ResolvedRoles;
declare const identity: WireIdentity;
declare const rpc: RpcCaller;

// control actor-by-hand TS2322
// @ts-expect-error
export const forgedActor: Actor = { kind: "anonymous" };
// twin actor-by-hand
export const realActor: Actor = actor;

// control roles-by-hand TS2322
// @ts-expect-error
export const forgedRoles: ResolvedRoles = { roles: ["librarian"] };
// twin roles-by-hand
export const realRoles: ResolvedRoles = roles;

// control identity-by-hand TS2353
// @ts-expect-error
export const forgedIdentity: WireIdentity = { actorId: null, assurance: null };
// twin identity-by-hand
export const realIdentity: WireIdentity = identity;

// control empty-identity TS2741
// @ts-expect-error
export const emptyIdentity: WireIdentity = {};
// twin empty-identity
export const nobody: WireIdentity | null = null;

// control call-as-an-actor TS2345
// @ts-expect-error
export const sentActor = rpc.call("loan_return_item", {}, actor);
// twin call-as-an-actor
export const sentIdentity = rpc.call("loan_return_item", {}, identity);

// The declarations of the interface book (section 22), with the `readonly` of K1. `Same` holds only for identical types.
type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Row = Readonly<Record<string, GuardValue>>;
type Commit = "not_committed" | "unknown";
type Shape =
  | { readonly kind: "anonymous" }
  | { readonly kind: "human"; readonly id: string; readonly claims: Row | null; readonly assurance: "single" | "multi" }
  | { readonly kind: "system"; readonly entry: SystemEntry; readonly onBehalfOf: string | null };
type Opened = { readonly actorId: string | null; readonly assurance: Assurance | null };
type Failure = { readonly sqlstate: string; readonly message: string; readonly detail: string | null; readonly hint: string | null };
type Outcome<R> =
  | { readonly outcome: "committed"; readonly value: R; readonly effects: readonly string[] | null }
  | { readonly outcome: "refused"; readonly failure: DbFailure }
  | { readonly outcome: "transport_failed"; readonly commit: Commit }
  | { readonly outcome: "unknown_failure"; readonly commit: Commit; readonly sqlstate: string | null };
type Refused =
  | { readonly kind: "invalid_input"; readonly issues: readonly FieldIssue[] }
  | { readonly kind: "guard_unsatisfied"; readonly event: string; readonly blockedBy: "state" | "guard"; readonly reason: string; readonly retryAt?: string }
  | { readonly kind: "forbidden"; readonly event: string; readonly role: string; readonly mfaRequired?: true }
  | { readonly kind: "invariant_violated"; readonly invariant: string; readonly edge?: { readonly trigger: string; readonly count: number } }
  | { readonly kind: "temporarily_unavailable"; readonly commit?: Commit }
  | { readonly kind: "misconfigured"; readonly commit: "not_committed" };
type Classified =
  | { readonly kind: RefusalKind; readonly stage: Stage; readonly word: string | null }
  | { readonly kind: "invariant"; readonly invariant: string; readonly edge?: { readonly trigger: string; readonly count: number } }
  | { readonly kind: "misconfigured" };
type Args = Readonly<Record<string, unknown>>;

export const declared: readonly [
  Same<Assurance, "single" | "multi">,
  Same<Claims, Row>,
  Same<ActorShape, Shape>,
  Same<WireIdentity, { readonly __wire: never }>,
  Same<ResolvedRoles, { readonly roles: readonly string[] } & { readonly __resolved: never }>,
  Same<typeof createActorResolver, (d: { readonly session: SessionReader; readonly row: ActorRowReader; readonly policy: ActorPolicy }) => { resolve(): Promise<Actor> }>,
  Same<typeof rolesOf, (set: Pick<PlanSet, "roles">, actor: Actor, subject?: { readonly operation: RunPlan; readonly row: Row | null }) => ResolvedRoles>,
  Same<OpenedIdentity, Opened>,
  Same<typeof openIdentity, (identity: WireIdentity) => OpenedIdentity>,
  Same<typeof wireArguments, (functions: Readonly<Record<string, FunctionSignature>>, rpc: string, args: Args, identity: WireIdentity | null) => Args>,
  Same<typeof forgeActor, { human(id: string, claims: Record<string, GuardValue> | null, assurance?: Assurance): Actor; anonymous(): Actor; system(entry: SystemEntry, onBehalfOf?: string): Actor }>,
  Same<typeof sealIdentity, (opened: OpenedIdentity) => WireIdentity>,
  Same<Clock, { now(): Date }>,
  Same<FactScalar, string | number | boolean | null>,
  Same<FactReader, { readFields(view: string, id: string, fields: readonly string[]): Promise<Readonly<Record<string, FactScalar>> | null> }>,
  Same<Exclude<Json, object>, string | number | boolean | null>,
  Same<Extract<Json, object>, readonly Json[] | { [k: string]: Json }>,
  Same<RpcReturn, Json>,
  Same<DbFailure, Failure>,
  Same<CommitOutcome<Json>, Outcome<Json>>,
  Same<RpcCallOptions, { readonly tracksEffects?: boolean }>,
  Same<RpcCaller, { call(rpc: string, args: Args, identity: WireIdentity | null, options?: RpcCallOptions): Promise<CommitOutcome<RpcReturn>> }>,
  Same<ListCaller, { list(rpc: string, after: readonly string[] | null, identity: WireIdentity): Promise<CommitOutcome<Json>> }>,
  Same<SessionReader, { read(): Promise<{ readonly userId: string | null; readonly assurance: Assurance; readonly profile: unknown }> }>,
  Same<ActorRowReader, { claimsOf(userId: string, policy: ActorPolicy): Promise<Row | null> }>,
  Same<Result<1, 2>, { readonly ok: true; readonly value: 1 } | { readonly ok: false; readonly error: 2 }>,
  Same<FieldIssue, { readonly path: string; readonly code: string; readonly message: string }>,
  Same<ActionError, Refused>,
  Same<ActionResult<1>, Result<1, ActionError>>,
  Same<typeof classifyDbFailure, (f: DbFailure, set: Pick<PlanSet, "invariantMessages">, event: string) => Classified | undefined>,
  Same<typeof commitOfDbError, (sqlstate: string) => Commit>,
] = [
  true,
  true, true, true, true, true, true, true, true, true, true, true, true, true, true, true,
  true, true, true, true, true, true, true, true, true, true, true, true, true, true, true,
];
