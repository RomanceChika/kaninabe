import type { CreateRuleDef, DeleteRuleDef, EngineReason, GuardEnv, Stage, TransitionDef, WriteRuleDef } from "@kaninabe/contract/plan";

/** What a decision reads besides the table: the roles of the actor and the values that guards name. */
export interface DecisionContext {
  readonly actorRoles: readonly string[];
  readonly env: GuardEnv;
}

/** A refusal. `detail` holds only the fields of its reason. */
export type Rejected = {
  readonly allowed: false;
  readonly reason: EngineReason;
  readonly stage: Stage;
  readonly detail: {
    readonly expectedFrom?: readonly string[];
    readonly allowedRoles?: readonly string[];
    readonly guardSource?: string;
    readonly unresolvedPaths?: readonly string[];
    readonly otherwiseForbidden?: string;
  };
};

export type FireDecision = { readonly allowed: true; readonly transition: TransitionDef; readonly permit: Permit } | Rejected;
export type CreateDecision = { readonly allowed: true; readonly rule: CreateRuleDef; readonly permit: Permit } | Rejected;
export type DeleteDecision = { readonly allowed: true; readonly rule: DeleteRuleDef; readonly permit: Permit } | Rejected;
export type WriteDecision = { readonly allowed: true; readonly rule: WriteRuleDef; readonly permit: Permit } | Rejected;

/** The proof of an allowed decision. Only the engine makes one. */
export type Permit = { readonly __permit: never };
