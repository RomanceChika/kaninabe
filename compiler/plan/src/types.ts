import type { CheckId, SourceLoc, SubjectRef } from "@kaninabe/base/findings";
import type { SqlScalarType } from "@kaninabe/contract/plan";
import type { DecimalText, Node, ValueKind, WholeNumber } from "@kaninabe/expr";

export type Ident = string & { readonly __ident: never }; // a PostgreSQL identifier: a to z, 0 to 9 and _, no digit in front, ≤ 63 bytes, no name of a system column, not 63 times _
export type SchemaSlot = 'base' | 'exposed' | 'platform_auth'; // the profile maps slots to names
export type PlatformRoleSlot = 'anonymous' | 'authenticated' | 'privileged' | 'api_connector';
export interface QName { readonly schema: SchemaSlot; readonly name: Ident }
/** What an array can hold. PostgreSQL has one type for an array of any number of dimensions, so an array of an array would be a second spelling of one type. */
export type PgElement = SqlScalarType | { readonly rowOf: QName } | { readonly range: 'tstzrange' | 'daterange' };
export type PgType = PgElement | { readonly array: PgElement };
export type FunctionKey = string & { readonly __fn: never }; // 'exposed.create_loan(uuid,jsonb)': QName + canonical argument types
export type AggregateName = string & { readonly __agg: never };
export type RoleId = string & { readonly __role: never };
export type RuleId = string & { readonly __rule: never };
export type EventId = string & { readonly __event: never };
export type OperationId = string & { readonly __op: never };
export type QueryId = string & { readonly __query: never };
export type InvariantId = string & { readonly __inv: never };
export type EffectId = string & { readonly __effect: never };
export type JobId = string & { readonly __job: never };
export type ScreenId = string & { readonly __screen: never };
/** The ids that a spec gives. No name of the database and no checked value is one of them. */
export interface SpecIds { readonly aggregate: AggregateName; readonly role: RoleId; readonly rule: RuleId; readonly event: EventId; readonly operation: OperationId; readonly query: QueryId;
  readonly invariant: InvariantId; readonly effect: EffectId; readonly job: JobId; readonly screen: ScreenId }
export type RowAlias = 'target' | 'actor' | 'new' | 'old' | NumberedRow;
export type NumberedRow = Ident & { readonly __row: never }; // 'guard0', 'lock2': made by `numberedRow` only
export interface ReachStep { readonly table: QName; readonly via: Ident }
export type ParamName = Ident & { readonly __param: never }; // 'p_…', made by `paramName` only; fixed names come from contract PARAMS
/** A constant with its type in SQL. A number and a decimal are of the checked types of `expr`, so no unchecked number reaches SQL. */
export type TypedValue =
  | { readonly type: 'boolean'; readonly value: boolean } | { readonly type: 'integer' | 'bigint'; readonly value: WholeNumber } | { readonly type: 'numeric'; readonly value: DecimalText }
  | { readonly type: 'uuid' | 'text' | 'timestamp with time zone' | 'date' | 'jsonb'; readonly value: string };
/** A value in SQL. There is no 'session' operand: an actor attribute in SQL is a column of the locked actor row (R36, F5). */
export type Operand =
  | { readonly k: 'column'; readonly row: RowAlias; readonly column: Ident }
  | { readonly k: 'reach'; readonly from: RowAlias; readonly steps: readonly ReachStep[]; readonly column: Ident }              // scalar subquery along foreign keys
  | { readonly k: 'param'; readonly name: ParamName }
  | { readonly k: 'change'; readonly param: ParamName; readonly key: Ident; readonly type: PgType; readonly onAbsent: Operand } // value of a change-set key
  | ({ readonly k: 'literal' } & (TypedValue | { readonly type: SqlScalarType; readonly value: null }))
  | { readonly k: 'actor_id' } | { readonly k: 'now' };
export interface Cond { readonly ast: Node<string>;                                         // expr AST whose path positions are keys of `bind`
  readonly bind: Readonly<Record<string, Operand>>; readonly kinds: Readonly<Record<string, ValueKind>>; readonly source: string } // source: the spec text, for comments and messages only
export type CondOrConst = { readonly c: 'always' } | { readonly c: 'never' } | { readonly c: 'cond'; readonly cond: Cond };
export interface LoweringProblem {                                                 // [data] what a plan function reports instead of a Finding; always an error
  readonly id: CheckId; readonly message: string; readonly at: SourceLoc; readonly fix: string; readonly subject: SubjectRef;
  readonly class: 'invalid' | 'unsupported';      // unsupported: the spec is legal but v3.0 does not lower it ("not supported", R37, P7)
  readonly legacy?: string;                       // the legacy check id this problem replaces (R20)
}
/** What every plan that makes a function says about it. The privileges of all functions are put together from these, once, by `finalGrants`. */
export interface MadeFunction { readonly key: FunctionKey; readonly name: QName; readonly args: readonly PgType[]; readonly executors: readonly PlatformRoleSlot[] }
export interface Lowered<P> { readonly plan: P; readonly problems: readonly LoweringProblem[] } // the result of every plan function (R12)
