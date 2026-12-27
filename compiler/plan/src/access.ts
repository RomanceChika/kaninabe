import type { SourceLoc } from "@kaninabe/base/findings";
import type { GuardData, RoleTables } from "@kaninabe/contract/plan";
import type { AggregateName, Cond, CondOrConst, EffectId, EventId, FunctionKey, Ident, MadeFunction, PlatformRoleSlot, QName, ReachStep, RoleId, RuleId, SchemaSlot } from "./types.ts";

export interface AccessPlan { readonly roles: readonly RolePlan[]; readonly closure: Readonly<Record<RoleId, readonly RoleId[]>>;        // reflexive transitive `implies`
  readonly helpers: readonly HelperPlan[];                   // one for each role that a policy asks for, whatever the number of its tables
  readonly tables: readonly TableAccess[]; readonly grants: AccessGrants; readonly roleTables: RoleTables } // roleTables: the contract value the runtime reads (R13)
export interface RolePlan { readonly id: RoleId; readonly ground: RoleGround; readonly gates: readonly ClaimGround[] }
export type RoleGround =
  | { readonly g: 'session'; readonly kind: 'anonymous' | 'system' }                                 // what the caller says is no ground. A null actor id alone is no proof of `system`
  | { readonly g: 'actor_row'; readonly actorTable: QName; readonly claim: ClaimGround | null }               // the default login role: the actor's row must exist (R36, F3)
  | ClaimGround
  | { readonly g: 'binding'; readonly table: QName; readonly column: Ident; readonly hops: readonly ReachStep[] }; // row column == actor id, 0..2 hops from the target
export interface ClaimGround { readonly g: 'claim'; readonly actorTable: QName; readonly field: Ident; readonly values: readonly string[] | null } // null = boolean column
export interface LoweredRule { readonly id: RuleId; readonly index: number;                          // one per declared rule, declared order; never merged or split
  readonly by: readonly RoleId[]; readonly actorBound: readonly Ident[]; readonly when: CondOrConst; readonly guard: GuardData | null; readonly guardSource: string | null;   // guard = expr.toGuardData of the same expression as `when`
  readonly fields: readonly Ident[] | null; readonly effects: readonly EffectId[]; readonly origin: SourceLoc }
export interface TableAccess { readonly table: QName; readonly aggregate: AggregateName;
  readonly creates: readonly LoweredRule[]; readonly writes: readonly LoweredRule[]; readonly deletes: readonly LoweredRule[];
  readonly transitions: readonly { readonly event: EventId; readonly machine: string; readonly stateColumn: Ident; readonly from: readonly string[]; readonly to: string; readonly rule: LoweredRule }[];
  readonly reads: readonly ReadVisibility[]; readonly policies: readonly PolicyPlan[]; readonly sessionAlive: boolean }
export interface ReadVisibility { readonly rule: RuleId; readonly role: RoleId; readonly scope: 'all' | 'own' | 'context'; readonly filters: readonly Cond[]; readonly when: CondOrConst; readonly guard: GuardData | null; readonly hidden: readonly Ident[] }
export interface PolicyPlan { readonly name: Ident; readonly table: QName; readonly to: PlatformRoleSlot; readonly permissive: boolean; readonly command: 'select';
  readonly using: { readonly role: RoleId; readonly visibility: RuleId } | { readonly sessionAlive: true }; readonly fromRule: RuleId | 'session_alive' }
export interface HelperPlan { readonly fn: MadeFunction; readonly role: RoleId; readonly returns: 'boolean' | { readonly actorField: Ident }; readonly security: 'definer'; readonly reads: 'actor_own_row' }
/** What access alone decides: tables, schemas and the range of the sweep. It names no function. */
export interface AccessGrants {                                                    // closed world: everything not listed is revoked
  readonly tables: readonly { readonly table: QName; readonly surface: readonly { readonly role: Exclude<PlatformRoleSlot, 'privileged'>; readonly grants: readonly ['select'] | readonly [] }[]; readonly privileged: readonly ['select'] | readonly [] }[];
  readonly sweep: { readonly schemas: readonly SchemaSlot[] };                                 // the permission sweep: every undeclared function in these schemas loses EXECUTE (R36, F4)
  readonly sequences: 'none_for_surface_roles'; readonly schemaCreate: 'none_for_surface_roles'; readonly temp: 'none_for_surface_roles_and_public';
  readonly exposure: { readonly exposedSchemas: readonly ['exposed']; readonly otherApis: 'dropped'; readonly publicationTables: 'none' } }
/** Made by `finalGrants` only, after the last plan that makes a function. `emit/sql` and `checkClosed` of `lower` read the same value. */
export interface FunctionGrant extends MadeFunction { readonly handWritten: boolean }
/** What the owner of the functions does to a table. Row level security holds for the owner too, so each of these is a policy, and what is not listed fails. `lock` is `for share` and `for update` without a change of the row. */
export interface OwnerAccess { readonly table: QName; readonly does: readonly ('select' | 'lock' | 'update' | 'insert')[] }
export interface GrantsPlan extends Omit<AccessGrants, 'sweep'> { readonly functions: readonly FunctionGrant[]; readonly owner: readonly OwnerAccess[]; readonly sweep: AccessGrants['sweep'] & { readonly declared: readonly FunctionKey[] } }
