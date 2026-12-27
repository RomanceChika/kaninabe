import type { SourceLoc } from "@kaninabe/base/findings";
import type { GuardData, OperationShape, PlanSet, RunParamSource, SHAPE_ORDER, Stage } from "@kaninabe/contract/plan";
import type { ValueKind } from "@kaninabe/expr";
import type { LockPlan } from "./locks.ts";
import type { AggregateName, Cond, EventId, FunctionKey, Ident, JobId, Operand, OperationId, ParamName, PgType, QName, RoleId, RuleId } from "./types.ts";

export interface OperationPlans {
  readonly operations: readonly OperationPlan[];             // the decision units
  readonly functions: readonly FunctionPlan[];               // the SQL units (R13)
  readonly manual: readonly ManualOperation[];
  readonly planSet: PlanSet;                        // the contract value the runtime executes: assembled here (R13); printed by emit/ts with `satisfies PlanSet`
}
export interface OperationPlan {
  readonly id: OperationId; readonly label: string;
  readonly aggregate: AggregateName; readonly table: QName; readonly shape: OperationShape;
  readonly entry: EntryPlan;
  readonly inputs: readonly InputPlan[];                     // user-facing input facts (not DB parameters)
  readonly attributes: { readonly destructive: boolean; readonly bulk: boolean; readonly touchesPersonal: boolean };
  readonly computes: readonly string[]; readonly hooks: readonly string[];     // names of hand functions the executor requires (extension points)
  readonly rules: readonly AffordanceRule[];                 // one row per declared rule, declared order: what screens, checks and decideAffordance read
  readonly transition: { readonly event: EventId; readonly machine: string; readonly stateColumn: Ident; readonly from: readonly string[]; readonly to: string } | null;
  readonly fn: FunctionKey | null;                  // null for a manual operation with no declared decision function
  readonly authz: AuthzPlan;
  readonly order: (typeof SHAPE_ORDER)[OperationShape];                                      // copied from the contract table for this shape; the plan holds no order of its own
  readonly resend: ResendPlan | null;
  readonly external: null;                          // user_sync is "not supported" in v3.0 (R37); the field exists so v3.1 adds a type, not a field
  readonly origin: SourceLoc;
}
export interface InputPlan { readonly name: string; readonly column: Ident | null; readonly kind: ValueKind; readonly values: readonly string[] | null; readonly required: boolean;
  readonly source: 'user' | 'server' | 'route' | 'expected_state' | 'computed'; readonly constraints: readonly Ident[] } // constraints: names of ConstraintPlans the zod schema must carry
export interface AffordanceRule { readonly rule: RuleId; readonly roles: readonly RoleId[]; readonly guard: GuardData | null; readonly guardSource: string | null; readonly fields: readonly string[] | null }
export type EntryPlan = { readonly e: 'action'; readonly action: string } | { readonly e: 'save'; readonly usecase: string; readonly save: string } | { readonly e: 'system'; readonly origins: readonly SystemOrigin[] };
export type SystemOrigin = { readonly o: 'job_fires'; readonly job: JobId } | { readonly o: 'sign_in_runs'; readonly branch: string } | { readonly o: 'inbound_emits'; readonly integration: string } | { readonly o: 'effect_snapshot'; readonly event: EventId } | { readonly o: 'scan'; readonly route: string };
export interface AuthzPlan { readonly state: readonly { readonly event: EventId; readonly from: readonly string[]; readonly to: string }[] | null;                                    // null = stage absent, not "true"
  readonly rules: readonly { readonly rule: RuleId; readonly roles: readonly RoleId[]; readonly bound: readonly { readonly column: Ident; readonly value: Operand }[]; readonly when: Cond | null }[] } // role stage: OR of the roles. guard stage: OR over (role-of-rule AND when). One list, so a role cannot lose its condition
export interface ResendPlan { readonly policy: { readonly p: 'own'; readonly creator: Ident } | { readonly p: 'recorded' } | { readonly p: 'conflict' };
  readonly compared: readonly { readonly column: Ident; readonly value: Operand }[]; readonly digest: { readonly table: QName; readonly ttl: 'short' } | null }
export interface FunctionPlan { readonly key: FunctionKey; readonly name: QName; readonly kind: 'single' | 'save' | 'inbound';
  readonly params: readonly ParamPlan[]; readonly returns: { readonly rowOf: QName } | { readonly composite: readonly (readonly [Ident, PgType])[] } | 'void';
  readonly arms: readonly OperationId[];                     // closed list; an event not listed is refused as conflict
  readonly body: BodyPlan; readonly security: 'definer'; readonly searchPath: ''; readonly executors: readonly ['privileged'] }
export interface ParamPlan { readonly name: ParamName; readonly type: PgType; readonly role: ParamRole; readonly source: RunParamSource | { readonly kind: 'identity' } } // identity: written by the adapter, never by the plan
export type ParamRole = { readonly r: 'idempotency_key' } | { readonly r: 'target_id' } | { readonly r: 'actor' } | { readonly r: 'on_behalf_of' }   // on_behalf_of: record only; never inside AuthzPlan (F6)
  | { readonly r: 'expected_self'; readonly column: Ident } | { readonly r: 'expected_other'; readonly table: QName; readonly column: Ident; readonly anchor: Operand }
  | { readonly r: 'next_state' } | { readonly r: 'event_id' } | { readonly r: 'values'; readonly fields: readonly Ident[] } | { readonly r: 'changes'; readonly fields: readonly Ident[] }
  | { readonly r: 'column'; readonly column: Ident; readonly origin: 'input' | 'computed' | 'records_actor' | 'records_time' } | { readonly r: 'effects' } | { readonly r: 'input' };
export interface BodyPlan {                // fields are stages; emit/sql prints them in this order and no other
  readonly validate: readonly Validation[];
  readonly locks: LockPlan;                         // from lower/locks
  readonly clock: boolean;                          // `now` captured once, after the locks. True for every operation that writes a record: `now` of the spec, the guards and `occurred_at` are this one value
  readonly captures: readonly { readonly name: 'before'; readonly columns: readonly Ident[]; readonly of: 'target' }[];                  // always after the locks
  readonly preWrite: readonly PreWrite[];
  readonly write: WritePlan;
  readonly classify: readonly { readonly stage: Stage; readonly test: 'premises' | 'state_pairs' | 'role' | 'visible' | 'guard' | 'resend' | 'race' }[];    // classification of the refusal; sequence = OperationPlan.order
  readonly postChecks: readonly PostCheck[];                 // erased link, frozen owner, recreated-after-delete: after role and guard classification
  readonly audit: AuditPlan; readonly calls: readonly CallPlan[]; readonly effects: { readonly source: 'param' | 'none'; readonly gate: readonly Ident[] | null };
  readonly inbound: { readonly eventIdTable: QName; readonly onConflict: 'ignore' | 'refuse' } | null;         // kind 'inbound': record and transition in this one function (one transaction)
}
export type Validation = { readonly v: 'empty_changes' } | { readonly v: 'unknown_change_keys'; readonly allowed: readonly Ident[] } | { readonly v: 'uuid_shape'; readonly param: ParamName };
export type PreWrite = { readonly p: 'resend_branch' } | { readonly p: 'actor_bind'; readonly column: Ident };
export type WritePlan =
  | { readonly w: 'insert'; readonly columns: readonly { readonly column: Ident; readonly value: Operand; readonly coalesceDefault: boolean }[]; readonly onConflict: 'id_do_nothing' }
  | { readonly w: 'update'; readonly set: readonly { readonly column: Ident; readonly value: Operand }[]; readonly where: WriteWhere } | { readonly w: 'delete'; readonly where: WriteWhere }
  | { readonly w: 'steps'; readonly steps: readonly { readonly call: FunctionKey; readonly args: readonly { readonly param: ParamName; readonly value: Operand }[] }[] };
export interface WriteWhere { readonly premises: readonly Premise[]; readonly authz: true }
export type Premise = { readonly p: 'target_id' } | { readonly p: 'expected_self'; readonly column: Ident } | { readonly p: 'expected_other'; readonly table: QName; readonly column: Ident; readonly anchor: Operand };
export type PostCheck = { readonly p: 'erased_link'; readonly fk: Ident; readonly value: Operand; readonly word: string } | { readonly p: 'frozen_owner'; readonly fk: Ident; readonly personal: readonly Ident[]; readonly word: string }
  | { readonly p: 'recreated'; readonly event: OperationId; readonly entityId: Operand };
export interface AuditPlan { readonly event: { readonly fixed: OperationId } | { readonly param: 'event_id' }; readonly entity: AggregateName; readonly entityId: Operand; readonly actor: boolean; readonly onBehalfOf: boolean;
  readonly payload: { readonly from: 'values' | 'changes'; readonly redact: readonly Ident[] } | { readonly states: true } | null }
export type CallPlan = { readonly c: 'end_sessions'; readonly fn: FunctionKey; readonly events: readonly EventId[] };
export interface ManualOperation { readonly id: OperationId; readonly derivable: boolean;             // derivable AND manual is a problem; so is underivable AND not manual (A15 both ways)
  readonly decision: { readonly fn: FunctionKey } | { readonly notComparable: string };                        // decision-only comparison with the engine (R36, F7); notComparable is a warning that cannot be accepted silently
  readonly handCreateResend: { readonly fn: FunctionKey; readonly policy: ResendPlan['policy'] } | null } // hand create functions keep the resend test
