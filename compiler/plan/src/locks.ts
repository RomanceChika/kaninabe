import type { SourceLoc } from "@kaninabe/base/findings";
import type { RowSelector } from "./schema.ts";
import type { FunctionKey, Ident, Operand, QName, ReachStep } from "./types.ts";

export interface WriteShape { readonly fn: FunctionKey; readonly table: QName; readonly kind: 'insert' | 'update' | 'delete';
  readonly target: Operand | null;                                                           // id of the written row; null for insert
  readonly actorTable: QName | null; readonly occParents: readonly { readonly table: QName; readonly via: Ident }[];
  readonly guardReads: readonly { readonly steps: readonly ReachStep[] }[];                                              // parents a guard reads by reach, the middle of a chain included
  readonly writtenRefs: readonly { readonly column: Ident; readonly references: QName; readonly value: Operand }[];
  readonly createKey: Operand | null; readonly captures: boolean; readonly at: SourceLoc }
export type LockReason = 'target' | 'actor' | 'occ_parent' | 'guard_parent' | 'create_key' | 'closure_trigger' | 'closure_cascade' | 'trigger_decl' | 'copy_source' | 'ref_anchor' | 'erased_link' | 'frozen_owner';
export interface LockStatement { readonly table: QName; readonly mode: 'share' | 'update'; readonly rows: readonly RowSelector[]; readonly orderById: boolean; readonly why: readonly LockReason[] }
export interface LockPlan { readonly statements: readonly LockStatement[] } // the actor's table first, then by qualified table name in byte order; one statement per table; strongest mode wins
