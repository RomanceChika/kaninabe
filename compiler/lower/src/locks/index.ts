import { checkId } from "@kaninabe/base/findings";
import type { AccessPlan, ClaimGround, CondOrConst, LockPlan, Lowered, LoweringProblem, Operand, QName, RolePlan, RowSelector, SchemaPlan, TableAccess, TablePlan, WriteShape } from "@kaninabe/plan";

type Input = Parameters<typeof planLocks>[0];

const isOne = (a: QName, b: QName): boolean => a.schema === b.schema && a.name === b.name;

/** Every table whose row of the actor a role is judged on. */
const actorTablesOf = ({ ground, gates }: RolePlan): readonly QName[] => {
  const claims: readonly (ClaimGround | null)[] = [...gates, ground.g === "actor_row" ? ground.claim : null];
  return [...("actorTable" in ground ? [ground.actorTable] : []), ...claims.flatMap((claim) => claim?.actorTable ?? [])];
};

const readsOther = (operand: Operand): boolean =>
  operand.k === "reach" || (operand.k === "column" && operand.row !== "target" && operand.row !== "actor") || (operand.k === "change" && readsOther(operand.onAbsent));

/** Whether a condition of the table, of whatever rule, reads another row than the written one and the actor's. */
const readsOtherRow = ({ creates, writes, deletes, transitions, reads }: TableAccess): boolean => {
  const rules = [...creates, ...writes, ...deletes, ...transitions.map(({ rule }) => rule), ...reads];
  const conditions = [...rules.map(({ when }): CondOrConst => when), ...reads.flatMap(({ filters }) => filters.map((cond): CondOrConst => ({ c: "cond", cond })))];
  return conditions.some((one) => one.c === "cond" && Object.values(one.cond.bind).some(readsOther));
};

/** What this version plans no lock for. A shape is refused by name, so that no lock is left out in silence. */
function unplannedOf({ schema, access, write }: Input, actorTable: QName | null): readonly string[] {
  const isMade = (table: QName): boolean => schema.tables.some(({ name }) => isOne(name, table));
  const allOf = (table: QName): readonly TablePlan[] => [...schema.tables, ...schema.frameworkTables].filter(({ name }) => isOne(name, table));
  const written = allOf(write.table);
  const rules = access.tables.filter((one) => isOne(one.table, write.table));
  const judged = access.roles.flatMap(actorTablesOf);
  const rows: readonly (readonly [boolean, string])[] = [
    [write.kind !== "update", `a write of the kind ${write.kind}`],
    [write.target?.k !== "param", "a target that no parameter names"],
    [write.occParents.length > 0, "the state of a parent"],
    [write.guardReads.length > 0, "a guard that reads a parent"],
    [write.writtenRefs.length > 0, "a reference that is written"],
    [write.createKey !== null, "the key of a creation"],
    [write.captures, "a row that is captured"],
    [!isMade(write.table), `a table that the spec does not make: ${write.table.name}`],
    [written.some(({ origin }) => origin !== "spec"), `a table that is written by hand or by the framework: ${write.table.name}`],
    [written.some(({ triggers }) => triggers.length > 0), `a table with a trigger: ${write.table.name}`],
    [written.some(({ appendOnly }) => appendOnly), `a table that only grows: ${write.table.name}`],
    [written.some(({ foreignKeys }) => foreignKeys.some(({ refuseErased }) => refuseErased?.freezesPersonal)), `a table whose personal columns are frozen by an owner: ${write.table.name}`],
    [rules.length === 0, `a table without rules of access: ${write.table.name}`],
    [rules.some(readsOtherRow), "a rule that reads another row"],
    [access.roles.some(({ ground }) => !("actorTable" in ground)), "a role that is not judged on the actor's own row"],
    ...(actorTable === null ? [[true, "an actor without a table"] as const] : [
      [!isMade(actorTable) || allOf(actorTable).some(({ origin }) => origin !== "spec"), `an actor in a table that the spec does not make: ${actorTable.name}`] as const,
      [!judged.some((table) => isOne(table, actorTable)), `an actor in a table that no role is judged on: ${actorTable.name}`] as const,
      [judged.some((table) => !isOne(table, actorTable)), "a role that is judged on a row of another table"] as const,
    ]),
  ];
  return rows.flatMap(([holds, what]) => (holds ? [what] : []));
}

const twoRowsOfOneTable = ({ table, at }: WriteShape): LoweringProblem => ({
  id: checkId("PL2"), message: `An operation on \`${table.name}\` also reads the actor's own row from it, to judge the role.`, at,
  fix: `This version does not support it: move the state that the operation changes to another entity than the actor \`${table.name}\`, or ground the roles in a field of another entity.`,
  subject: { kind: "table", id: table.name }, class: "unsupported",
});

/** The rows that an operation locks before it judges and writes: the row of the actor first, and then the row that it changes. */
export function planLocks(input: { readonly schema: SchemaPlan; readonly access: AccessPlan; readonly write: WriteShape }): Lowered<LockPlan> {
  const { fn, table, target, actorTable } = input.write;
  const unplanned = unplannedOf(input, actorTable);
  if (target === null || actorTable === null || unplanned.length > 0) throw new Error(`No locks are planned for ${fn}: this version does not lock for ${unplanned.join(", nor for ")}.`);
  const actorRow: RowSelector = { by: "id", value: { k: "actor_id" } };
  const targetRow: RowSelector = { by: "id", value: target };
  if (isOne(actorTable, table)) return { plan: { statements: [{ table, mode: "update", rows: [actorRow, targetRow], orderById: true, why: ["actor", "target"] }] }, problems: [twoRowsOfOneTable(input.write)] };
  return {
    plan: { statements: [{ table: actorTable, mode: "share", rows: [actorRow], orderById: false, why: ["actor"] }, { table, mode: "update", rows: [targetRow], orderById: false, why: ["target"] }] },
    problems: [],
  };
}
