import { checkId } from "@kaninabe/base/findings";
import { fixedNumber, idOf, madeFunction, namer } from "@kaninabe/plan";
import type { AccessPlan, Lowered, LoweringProblem, QueryPlan, QueryPlans, SchemaPlan } from "@kaninabe/plan";
import type { CompleteSpec, Query, TableDecl } from "@kaninabe/spec/model";
import { columnsOf, orderOf, placeOf, strangersOf, whereOf } from "./reader.ts";
import { checkOrder, checkShape } from "./shape.ts";

/** The rows of one part of a list. The spec has no key for it. */
const PAGE = fixedNumber(50);

const functionOf = ({ id }: Query): string => `list_${id}`;

/** A list is declared in the document of the table that it reads, as a list. */
function declarationProblems(tables: readonly TableDecl[], queries: readonly Query[]): readonly LoweringProblem[] {
  return tables.flatMap(({ table, migrations }) => migrations.flatMap(({ of, origin }) => {
    if (of.kind !== "function") return [];
    const query = queries.find((one) => functionOf(one) === of.name);
    if (query === undefined) return [];
    const { target } = query.aggregate;
    const about = { at: origin, subject: { kind: "table", id: table }, class: "invalid" } as const;
    return [
      ...(target.table === table ? [] : [{ ...about, id: checkId("PQ3"), message: `The function \`${of.name}\` reads \`${target.table}\` and is declared in the document of \`${table}\`.`, fix: `Move it to the document of \`${target.table}\`.` }]),
      ...(of.shape === "list" ? [] : [{ ...about, id: checkId("PQ4"), message: `The function \`${of.name}\` reads a list and is declared as \`${of.shape}\`.`, fix: "Write `shape: list`." }]),
    ];
  }));
}

function planOf(query: Query, spec: CompleteSpec, access: AccessPlan, schema: SchemaPlan, report: (problem: LoweringProblem) => void): readonly QueryPlan[] {
  const { id, origin } = query;
  const about = { at: origin, subject: { kind: "query", id }, class: "invalid" } as const;
  checkShape(query, spec.aggregates, spec.roles);
  const place = placeOf(query, access, schema);
  for (const role of strangersOf(query, place)) report({ ...about, id: checkId("PQ1"), message: `No read rule of \`${place.target.name}\` shows rows to \`${role}\`.`, fix: "Write a read rule that shows rows to the role, or take it out of `for`." });
  const name = namer(report)(functionOf(query), origin);
  const [where, columns] = [query.where.map((expr) => whereOf(expr, place, query)), columnsOf(query, place)];
  if (query.paging === "none") {
    report({ ...about, id: checkId("PQ2"), message: `\`${id}\` returns every row and does not say why they are few.`, fix: "Write `paging: cursor`." });
    return [];
  }
  if (query.paging !== "cursor") throw new Error(`the query ${id} has a \`paging\` that is not known`);
  checkOrder(query);
  return [{
    id: idOf("query", id), fn: madeFunction({ schema: "exposed", name }, [{ array: "text" }], ["authenticated"]), aggregate: idOf("aggregate", place.target.name), source: place.source,
    via: "rls", returns: "many", forRoles: query.for.map(({ target }) => idOf("role", target.id)), params: [], where, scopeCondition: null, columns, includes: [],
    orderBy: orderOf(query, place), paging: { kind: "cursor", limit: PAGE }, origin,
  }];
}

/** Which rows of which table each list reads, in which order, and who may ask for it. What this version cannot plan throws, and nothing of a query is left out in silence. */
export function planQueries(spec: CompleteSpec, access: AccessPlan, schema: SchemaPlan): Lowered<QueryPlans> {
  const queries = spec.queries.state === "loaded" ? spec.queries.value : [];
  if (new Set(queries.map(({ id }) => id)).size !== queries.length) throw new Error("two queries have one id");
  const problems: LoweringProblem[] = [...declarationProblems(spec.dataTables.state === "loaded" ? spec.dataTables.value : [], queries)];
  return { plan: { queries: queries.flatMap((query) => planOf(query, spec, access, schema, (problem) => problems.push(problem))) }, problems };
}
