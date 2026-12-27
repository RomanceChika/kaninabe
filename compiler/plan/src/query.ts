import type { SourceLoc } from "@kaninabe/base/findings";
import type { SqlScalarType } from "@kaninabe/contract/plan";
import type { ValueKind, WholeNumber } from "@kaninabe/expr";
import type { AggregateName, Cond, Ident, MadeFunction, QName, QueryId, ReachStep, RoleId } from "./types.ts";

export interface QueryPlans { readonly queries: readonly QueryPlan[] }
export interface QueryPlan { readonly id: QueryId; readonly fn: MadeFunction;
  readonly aggregate: AggregateName; readonly source: QName;                                                      // the API view (via 'rls') or the base table (via 'privileged')
  readonly via: 'rls' | 'privileged'; readonly returns: 'one' | 'many'; readonly forRoles: readonly RoleId[];
  readonly params: readonly { readonly name: string; readonly kind: ValueKind; readonly from: 'caller' | 'actor' }[];
  readonly where: readonly Cond[]; readonly scopeCondition: Cond | null;                                       // required when via is 'privileged' (two-layer model); absence is a lowering problem
  readonly columns: readonly { readonly path: string; readonly column: Ident; readonly field: string; readonly nullable: boolean; readonly kind: ValueKind; readonly machine: string | null }[];
  readonly includes: readonly { readonly name: string; readonly steps: readonly ReachStep[]; readonly columns: readonly Ident[] }[];
  readonly orderBy: readonly { readonly column: Ident; readonly direction: 'asc' | 'desc'; readonly type: SqlScalarType }[];
  readonly paging: { readonly kind: 'none'; readonly boundedBy: string } | { readonly kind: 'cursor'; readonly limit: WholeNumber }; readonly origin: SourceLoc }
