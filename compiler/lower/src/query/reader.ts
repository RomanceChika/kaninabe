import type { ValueKind } from "@kaninabe/expr";
import { operandOf } from "@kaninabe/lower/access";
import { condOf, idOf } from "@kaninabe/plan";
import type { AccessPlan, ColumnPlan, Cond, Ident, QueryPlan, SchemaPlan, TableAccess } from "@kaninabe/plan";
import type { Aggregate, Field, Query, SpecExpr } from "@kaninabe/spec/model";
import { checkField } from "./shape.ts";

/** The one that the test holds for. None and two are both a fault of the caller: of two, one would never be looked at. */
function onlyOne<T>(all: readonly T[], test: (one: T) => boolean, what: string): T {
  const [found, ...more] = all.filter(test);
  if (found === undefined || more.length > 0) throw new Error(`${what} is planned ${found === undefined ? "nowhere" : "twice"}`);
  return found;
}

/** The table that a query reads, as the tables and the access were planned. The policies of a table are found by its name: those of a second aggregate would let its rows through too. */
export interface Place { readonly target: Aggregate; readonly source: QueryPlan["source"]; readonly access: TableAccess; readonly columnOf: (field: Field) => ColumnPlan }

export function placeOf({ aggregate: { target } }: Query, plan: AccessPlan, schema: SchemaPlan): Place {
  const { name, columns } = onlyOne(schema.tables, ({ aggregate }) => aggregate === target.name, `the table of ${target.name}`);
  const access = onlyOne(plan.tables, ({ table }) => table.name === name.name, `the access to ${name.name}`);
  if (name.schema !== "base" || access.table.schema !== "base" || access.aggregate !== target.name) throw new Error(`the table of ${target.name} is not the one table of the base schema that its policies guard`);
  if ([...target.access.reads, ...access.reads].some(({ hidden }) => hidden.length > 0) || columns.some(({ hiddenBy }) => hiddenBy.length > 0)) throw new Error(`a read rule of ${target.name} hides a field, which no list keeps back yet`);
  const columnOf = (field: Field): ColumnPlan => {
    checkField(target, field);
    return onlyOne(columns, (column) => column.field === field.name, `the column of ${target.name}.${field.name}`);
  };
  return { target, source: { schema: name.schema, name: name.name }, access, columnOf };
}

/** A list reads its own row and nothing else, so a path that is no field of the row stops, and none becomes a column that it does not name. */
export function whereOf(expr: SpecExpr, { columnOf }: Place, { id, origin }: Query): Cond {
  if (expr.position !== "query_filter") throw new Error(`a condition that was checked as \`${expr.position}\` stands in the query ${id}`);
  return condOf(expr, ({ type: { resolved } }) => {
    if (resolved.root !== "row") throw new Error(`a condition of the query ${id} asks for more than the row`);
    const column: Ident = columnOf(resolved.field).name;
    return operandOf(resolved, () => column, origin);
  });
}

const kindOf = ({ type }: Field): ValueKind => {
  if (type.kind === "scalar") return type.value;
  return type.kind === "state" ? "enum" : type.kind;
};

/** The machine of a state column. A state without its machine would be shown as a text that nobody can name. */
function machineOf({ machines, name }: Aggregate, field: Field): string | null {
  const { type } = field;
  if (type.kind !== "state") return null;
  return onlyOne(machines, (machine) => machine.name === type.machine && machine.field === field, `the machine of ${name}.${field.name}`).name;
}

export function columnsOf({ columns }: Query, { target, columnOf }: Place): QueryPlan["columns"] {
  return columns.map(({ target: field }) => {
    const { name, nullable } = columnOf(field);
    return { path: field.name, column: name, field: field.name, nullable, kind: kindOf(field), machine: machineOf(target, field) };
  });
}

export function orderOf({ id, sort }: Query, { columnOf }: Place): QueryPlan["orderBy"] {
  return sort.map(({ field, direction }) => {
    const { name, nullable, type } = columnOf(field.target);
    if (nullable || typeof type !== "string") throw new Error(`the query ${id} is ordered by ${field.target.name}, which can be null or has no order`);
    return { column: name, direction, type };
  });
}

/** The roles of `for` that no read rule of the table names. The function asks for a role by a helper, and only a role that a policy asks for has one. */
export function strangersOf({ for: readers }: Query, { access }: Place): readonly string[] {
  return readers.map(({ target }) => target.id).filter((id) => !access.reads.some(({ role }) => role === idOf("role", id)));
}
