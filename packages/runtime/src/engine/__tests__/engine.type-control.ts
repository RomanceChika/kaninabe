// Every `control` line below must fail; the code beside it is the diagnostic it fails with. The line after each `twin` marker is the same shape that compiles.
import type { CreateRuleDef, DeleteRuleDef, EngineReason, GuardData, GuardEnv, MachineTable, Stage, TransitionDef, WriteRuleDef } from "@kaninabe/contract/plan";
import type { canFire, evaluateGuard, refusedRole, CreateDecision, DecisionContext, DeleteDecision, FireDecision, Permit, Rejected, WriteDecision } from "@kaninabe/runtime/engine";

// A real permit: what an allowed decision of `canFire` carries.
declare const allowed: Extract<ReturnType<typeof canFire>, { allowed: true }>;
declare const rejected: Rejected;

// control empty-object TS2741
// @ts-expect-error
export const forgedEmpty: Permit = {};
// twin empty-object
export const realEmpty: Permit = allowed.permit;

// control branded-object TS2322
// @ts-expect-error
export const forgedBrand: Permit = { __permit: true };
// twin branded-object
export const realBrand: Permit = allowed.permit;

// control string-object TS2322
// @ts-expect-error
export const forgedText: Permit = { __permit: "permit" };
// twin string-object
export const realText: Permit = allowed.permit;

// control number-object TS2322
// @ts-expect-error
export const forgedNumber: Permit = { __permit: 1 };
// twin number-object
export const realNumber: Permit = allowed.permit;

// control rejected-permit TS2339
// @ts-expect-error
export const leaked = rejected.permit;
// twin rejected-permit
export const kept = allowed.permit;

// control rejected-with-permit TS2353
// @ts-expect-error
export const withPermit: Rejected = { allowed: false, reason: "role_forbidden", stage: "role", detail: {}, permit: allowed.permit };
// twin rejected-with-permit
export const without: Rejected = { allowed: false, reason: "role_forbidden", stage: "role", detail: {} };

// The declarations of the interface book (section 22), with the `readonly` of K1. `Same` holds only for identical types.
type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
// permit-declaration
export const permitDeclared: Same<Permit, { readonly __permit: never }> = true;
type Detail = {
  readonly expectedFrom?: readonly string[];
  readonly allowedRoles?: readonly string[];
  readonly guardSource?: string;
  readonly unresolvedPaths?: readonly string[];
  readonly otherwiseForbidden?: string;
};
type Refusal = { readonly allowed: false; readonly reason: EngineReason; readonly stage: Stage; readonly detail: Detail };
type Context = { readonly actorRoles: readonly string[]; readonly env: GuardEnv };
type Allowed<K extends string, V> = { readonly allowed: true; readonly permit: Permit } & { readonly [P in K]: V };
type Flat<T> = { [K in keyof T]: T[K] };
type Fire = Flat<Allowed<"transition", TransitionDef>> | Refusal;
type Evaluation = { readonly value: "true" } | { readonly value: "false" } | { readonly value: "unknown"; readonly unresolvedPaths: readonly string[] };

export const declarations: {
  permit: Same<Permit, { readonly __permit: never }>;
  context: Same<DecisionContext, Context>;
  rejected: Same<Rejected, Refusal>;
  fire: Same<FireDecision, Fire>;
  create: Same<CreateDecision, Flat<Allowed<"rule", CreateRuleDef>> | Refusal>;
  remove: Same<DeleteDecision, Flat<Allowed<"rule", DeleteRuleDef>> | Refusal>;
  write: Same<WriteDecision, Flat<Allowed<"rule", WriteRuleDef>> | Refusal>;
  canFire: Same<typeof canFire, (table: MachineTable, event: string, ctx: Context & { readonly state: string }) => FireDecision>;
  evaluateGuard: Same<typeof evaluateGuard, (guard: GuardData, env: GuardEnv) => Evaluation>;
  refusedRole: Same<typeof refusedRole, (table: MachineTable, event: string, actorRoles: readonly string[]) => Refusal | null>;
} = { permit: true, context: true, rejected: true, fire: true, create: true, remove: true, write: true, canFire: true, evaluateGuard: true, refusedRole: true };
