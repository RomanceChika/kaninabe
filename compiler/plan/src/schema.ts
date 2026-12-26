import type { SourceLoc } from "@kaninabe/base/findings";
import type { WholeNumber } from "@kaninabe/expr";
import type { AggregateName, Cond, CondOrConst, Ident, InvariantId, MadeFunction, Operand, PgType, QName, ReachStep, RuleId, TypedValue } from "./types.ts";

export interface SchemaPlan { readonly tables: readonly TablePlan[]; readonly frameworkTables: readonly TablePlan[]; readonly views: readonly ApiViewPlan[]; readonly sequences: readonly SequencePlan[] }
export interface TablePlan {
  readonly name: QName; readonly aggregate: AggregateName | null; readonly origin: 'spec' | 'framework' | 'hand_written';             // hand_written: shape unknown; id and dependencies only
  readonly columns: readonly ColumnPlan[]; readonly primaryKey: readonly Ident[]; readonly constraints: readonly ConstraintPlan[]; readonly indexes: readonly IndexPlan[]; readonly foreignKeys: readonly ForeignKeyPlan[];
  readonly exclusions: readonly ExclusionPlan[]; readonly triggers: readonly TriggerPlan[];
  readonly appendOnly: boolean;                   // true ⇒ freeze trigger on update and delete AND a statement trigger that refuses TRUNCATE (R36, F16)
  readonly provenance: readonly SourceLoc[];
}
export interface ColumnPlan { readonly name: Ident; readonly field: string | null; readonly type: PgType; readonly nullable: boolean; readonly default: DefaultPlan | null;
  readonly suppliedBy: 'input' | 'db' | 'system' | 'copy' | 'derive'; readonly personal: boolean | null; readonly hiddenBy: readonly RuleId[]; readonly comment: string | null }
export type DefaultPlan = ({ readonly d: 'literal' } & TypedValue) | { readonly d: 'now' } | { readonly d: 'gen_uuid' } | { readonly d: 'initial_state'; readonly value: string } | { readonly d: 'nextval'; readonly sequence: QName };
export type FormatId = 'url' | 'email' | 'slug'; // regex text lives once, in contract FORMATS
/** `calendar`: the years 1 to 9999, the ones that every reader of a date can write. `finite`: a decimal that is a number, and neither infinity nor `NaN`. */
export type ConstraintPlan = { readonly name: Ident; readonly invariant: InvariantId | null } & (     // one vocabulary: CHECK (emit/sql) and zod (emit/ts). TS may be stricter, never looser
  | { readonly c: 'max_length'; readonly column: Ident; readonly max: WholeNumber } | { readonly c: 'range'; readonly column: Ident; readonly min: WholeNumber | null; readonly max: WholeNumber | null }
  | { readonly c: 'enum'; readonly column: Ident; readonly values: readonly string[] } | { readonly c: 'calendar'; readonly column: Ident; readonly type: 'date' | 'timestamp with time zone' } | { readonly c: 'finite'; readonly column: Ident } | { readonly c: 'pattern'; readonly column: Ident; readonly format: FormatId } | { readonly c: 'row'; readonly cond: Cond });
export type IndexReason = 'declared' | 'uniqueness' | 'foreign_key' | 'query' | 'dedupe';
export interface IndexPlan { readonly name: Ident; readonly columns: readonly Ident[]; readonly unique: boolean; readonly where: Cond | null; readonly reason: readonly IndexReason[] }
export interface ForeignKeyPlan { readonly name: Ident; readonly column: Ident; readonly references: QName; readonly onDelete: 'restrict' | 'cascade' | 'set_null' | 'set_default' | 'no_action';
  readonly refuseErased: { readonly erasedFlag: Ident; readonly word: string; readonly freezesPersonal: boolean } | null }
export interface ExclusionPlan { readonly name: Ident; readonly keys: readonly Ident[]; readonly range: readonly [Ident, Ident]; readonly where: Cond | null; readonly invariant: InvariantId | null } // half-open, gist
export interface SequencePlan { readonly name: QName; readonly ownedBy: { readonly table: QName; readonly column: Ident } | null; readonly start: WholeNumber | null }
export interface TriggerLock { readonly table: QName; readonly via: Ident; readonly mode: 'share' | 'update' }
export type TriggerPlan = { readonly name: Ident; readonly fn: MadeFunction; readonly table: QName; readonly timing: 'before' | 'after' | 'constraint_deferred';
    readonly events: readonly ('insert' | 'update' | 'delete' | 'truncate')[]; readonly ofColumns: readonly Ident[]; readonly when: Cond | null; readonly invariant: InvariantId | null;
    readonly locks: readonly TriggerLock[]; readonly alsoWrites: readonly { readonly table: QName; readonly write: 'update' | 'delete' | 'scrub'; readonly rows: RowSelector }[] } & (
  | { readonly family: 'check'; readonly cond: Cond }
  | { readonly family: 'copy'; readonly from: QName; readonly match: readonly (readonly [Ident, Ident])[]; readonly columns: readonly (readonly [Ident, Ident])[]; readonly remembersOwner: boolean }
  | { readonly family: 'derive'; readonly column: Ident; readonly rule: 'tail_number' | 'offset' | 'append' }
  | { readonly family: 'freeze'; readonly columns: readonly Ident[]; readonly unless: Cond | null }
  | { readonly family: 'refuse_truncate' }
  | { readonly family: 'ceiling'; readonly scope: readonly Ident[]; readonly max: WholeNumber | Operand; readonly countWhere: Cond | null }
  | { readonly family: 'ref'; readonly end: 'owner' | 'counterpart'; readonly cond: Cond; readonly anchor: QName }
  | { readonly family: 'cross'; readonly other: QName; readonly join: readonly (readonly [Ident, Ident])[]; readonly cond: Cond });
export type RowSelector = { readonly by: 'id'; readonly value: Operand } | { readonly by: 'fk'; readonly column: Ident; readonly pointsAt: Operand } | { readonly by: 'path'; readonly steps: readonly ReachStep[]; readonly pointsAt: Operand };
export interface ApiViewPlan { readonly name: QName; readonly over: QName; readonly columns: readonly { readonly name: Ident; readonly mask: CondOrConst }[]; readonly securityInvoker: true;
  readonly maskPredicates: readonly { readonly fn: QName; readonly security: 'invoker' }[] } // mask predicates are never definer (F20)
/** One declaration of a file name. A list, not a record: two declarations of one key must stay visible. key: `${objectKind}:${group}`. explicit: the document names this very object, so an object must exist for it. */
export interface MigrationName { readonly key: string; readonly file: string; readonly explicit: boolean; readonly at: SourceLoc }
export interface MigrationNameTable { readonly names: readonly MigrationName[] }
