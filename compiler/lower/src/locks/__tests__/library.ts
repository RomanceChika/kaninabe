import { fixedIdent, functionKey, idOf, madeFunction, paramName } from "@kaninabe/plan";
import type { AccessPlan, Cond, CondOrConst, Ident, LoweredRule, Operand, QName, ReadVisibility, RoleGround, RolePlan, SchemaPlan, SchemaSlot, TableAccess, TablePlan, TriggerPlan, WriteShape } from "@kaninabe/plan";

export const named = (name: string, schema: SchemaSlot = "base"): QName => ({ schema, name: fixedIdent(name) });
export const [LOANS, MEMBERS, BOOKS] = [named("loans"), named("members"), named("books")];
export const TARGET: Operand = { k: "param", name: paramName(fixedIdent("p_id")) };
const AT = { file: "docs/specs/domain/loan/loan.state_spec.md", pointer: "machine" };

export const tableOf = (name: QName, change: Partial<TablePlan> = {}): TablePlan => ({
  name, aggregate: null, origin: "spec", columns: [], primaryKey: [fixedIdent("id")], constraints: [], indexes: [], foreignKeys: [], exclusions: [], triggers: [], appendOnly: false, provenance: [AT], ...change,
});
export const schemaOf = (...tables: readonly TablePlan[]): SchemaPlan => ({ tables, frameworkTables: [], views: [], sequences: [] });
/** A trigger that does nothing but exist. */
export const triggerOf = (table: QName, event: "insert" | "update" | "delete"): TriggerPlan => ({
  name: fixedIdent("loans_freeze"), fn: madeFunction(named("loans_freeze"), [], []), table, timing: "before", events: [event], ofColumns: [], when: null, invariant: null, locks: [], alsoWrites: [], family: "freeze", columns: [], unless: null,
});

export const field = (name: string): Ident => fixedIdent(name);
export const claimOf = (actorTable: QName, values: readonly string[] | null = null): Extract<RoleGround, { g: "claim" }> => ({ g: "claim", actorTable, field: field(values === null ? "is_librarian" : "rank"), values });
export const roleOf = (id: string, ground: RoleGround, gates: RolePlan["gates"] = []): RolePlan => ({ id: idOf("role", id), ground, gates });
export const LIBRARIAN = roleOf("librarian", claimOf(MEMBERS));
export const MEMBER = roleOf("member", { g: "actor_row", actorTable: MEMBERS, claim: null });

/** A condition that reads these values, whatever its operands. */
export const condOn = (...operands: readonly Operand[]): Cond => {
  const names = operands.map((_operand, index) => `value${String(index)}`);
  return { ast: { kind: "null", path: "value0", span: { offset: 0, length: 14 } }, bind: Object.fromEntries(operands.map((operand, index) => [names[index], operand])), kinds: Object.fromEntries(names.map((name) => [name, "ref"])), source: "value0 is null" };
};
export const when = (...operands: readonly Operand[]): CondOrConst => ({ c: "cond", cond: condOn(...operands) });
export const ruleOf = (condition: CondOrConst): LoweredRule => ({ id: idOf("rule", "loan"), index: 0, by: [], actorBound: [], when: condition, guard: null, guardSource: null, fields: null, effects: [], origin: AT });
export const readOf = (change: Partial<ReadVisibility>): ReadVisibility => ({ rule: idOf("rule", "loan_read"), role: idOf("role", "member"), scope: "all", filters: [], when: { c: "always" }, guard: null, hidden: [], ...change });
export const moveOf = (condition: CondOrConst): TableAccess["transitions"][number] => ({ event: idOf("event", "return_loan"), machine: "loan", stateColumn: fixedIdent("state"), from: ["on_loan"], to: "returned", rule: ruleOf(condition) });
export const rulesOf = (table: QName, change: Partial<TableAccess> = {}): TableAccess => ({ table, aggregate: idOf("aggregate", "loan"), creates: [], writes: [], deletes: [], transitions: [], reads: [], policies: [], sessionAlive: false, ...change });

export const accessOf = (...roles: readonly RolePlan[]): AccessPlan => ({
  roles, closure: {}, helpers: [], tables: [LOANS, MEMBERS, BOOKS].map((table) => rulesOf(table)), roleTables: { implications: {}, gates: {}, authenticated: null, claims: [] },
  grants: { tables: [], sweep: { schemas: [] }, sequences: "none_for_surface_roles", schemaCreate: "none_for_surface_roles", temp: "none_for_surface_roles_and_public", exposure: { exposedSchemas: ["exposed"], otherApis: "dropped", publicationTables: "none" } },
});

/** A member gives a loan back: one row of `loans` changes, and the role is judged on the row of the person in `members`. */
export const GIVE_BACK: WriteShape = {
  fn: functionKey(named("apply_loan_transition", "exposed"), ["uuid"]), table: LOANS, kind: "update", target: TARGET, actorTable: MEMBERS,
  occParents: [], guardReads: [], writtenRefs: [], createKey: null, captures: false, at: AT,
};
export const LIBRARY = schemaOf(tableOf(BOOKS), tableOf(LOANS), tableOf(MEMBERS));
export const ROLES = accessOf(LIBRARIAN, MEMBER);
