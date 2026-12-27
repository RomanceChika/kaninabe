import type { Aggregate, Field, Query, Role } from "@kaninabe/spec/model";

const twice = (names: readonly string[]): boolean => new Set(names).size !== names.length;

/** Stops at a field that is not one of the aggregate itself. Two aggregates may have a field of one name, so a field is known by itself. */
export function checkField({ entity, name }: Aggregate, field: Field): void {
  if (!entity.fields.includes(field)) throw new Error(`${name} does not hold the field ${field.name} that a list names`);
}

/** What is wrong with the shape of a query for this version, in one word, or `null`. The list says what is planned, and whatever is not that stops. */
function misfitOf({ via, returns, params, scopeCondition, includes, boundedBy, columns, for: readers }: Query): string | null {
  if (via !== "rls") return "via";
  if (returns !== "many") return "returns";
  if (params.length > 0) return "params";
  if (scopeCondition !== null) return "scopeCondition";
  if (includes.length > 0) return "includes";
  if (boundedBy !== null) return "boundedBy";
  if (readers.length === 0 || twice(readers.map(({ target }) => target.id))) return "for";
  return twice(columns.map(({ target }) => target.name)) ? "columns" : null;
}

/** Stops at every query that this version does not plan. */
export function checkShape(query: Query, aggregates: readonly Aggregate[], roles: readonly Role[]): void {
  const misfit = misfitOf(query);
  if (misfit !== null) throw new Error(`the query ${query.id} has a \`${misfit}\` that no list is made of yet`);
  const { target } = query.aggregate;
  if (!aggregates.includes(target)) throw new Error(`the query ${query.id} reads an aggregate that the spec does not hold`);
  if (query.for.some(({ target: role }) => !roles.includes(role))) throw new Error(`the query ${query.id} names a role that the spec does not hold`);
}

/** Stops at an order that a cursor cannot follow. */
export function checkOrder({ id, sort, columns }: Query): void {
  const keys = sort.map(({ field }) => field.target);
  if (twice(keys.map(({ name }) => name)) || keys.at(-1)?.name !== "id") throw new Error(`the order of the query ${id} does not end with \`id\`, or names a field twice`);
  if (keys.some((key) => !columns.some(({ target }) => target === key))) throw new Error(`the query ${id} is ordered by a field that it does not show`);
}
