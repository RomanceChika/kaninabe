import type { AccessPlan, ColumnPlan, Lowered, LoweringProblem, PgType, QueryPlan, QueryPlans, SchemaPlan, TablePlan } from "@kaninabe/plan";
import { fixedIdent, idOf } from "@kaninabe/plan";
import { planQueries } from "@kaninabe/lower/query";
import type { Aggregate, CompleteSpec, Field, Query, Role, SpecExpr, TableDecl } from "@kaninabe/spec/model";
import { aggregate, at, clerk, dueAt, entityOf, expr, field, librarian, machine, member, pages, planned, read, reads, ref, specOf, staff, status, borrower } from "../../access/__tests__/library.ts";

/** The lists of the library: the specification of `access`, with the tables made by hand, because no unit plans them yet. */
export const loan: Aggregate = aggregate("loan", "loans", { ...reads(read("loan_read_staff", { by: [ref(librarian), ref(clerk)] })), machines: [machine([])] });
const [idField, titleField] = loan.entity.fields;
if (idField === undefined || titleField === undefined) throw new Error("a loan has an id and a title");
export const [id, title]: readonly [Field, Field] = [idField, titleField];

export const query = (name: string, change: Partial<Query> = {}): Query => ({
  id: name, aggregate: ref(loan), returns: "many", for: [ref(librarian)], via: "rls", params: [], where: [], scopeCondition: null,
  columns: [ref(id), ref(status), ref(dueAt)], includes: [], sort: [{ field: ref(dueAt), direction: "asc" }, { field: ref(id), direction: "desc" }], paging: "cursor", boundedBy: null, origin: at(`queries.${name}`), ...change,
});
export const filter = (source: string): SpecExpr => expr(source, "query_filter");

const TYPES: Readonly<Record<string, PgType>> = { id: "uuid", title: "text", status: "text", borrower_id: "uuid", due_at: "timestamp with time zone", pages: "integer" };
export const column = (field: string, change: Partial<ColumnPlan> = {}): ColumnPlan => ({ name: fixedIdent(field), field, type: TYPES[field] ?? "boolean", nullable: false, default: null, suppliedBy: "input", personal: null, hiddenBy: [], comment: null, ...change });
export const tableOf = ({ name, table, entity }: Aggregate, change: Partial<TablePlan> = {}): TablePlan => ({
  name: { schema: "base", name: fixedIdent(table) }, aggregate: idOf("aggregate", name), origin: "spec", columns: entity.fields.map((field) => column(field.name)), primaryKey: [], constraints: [], indexes: [], foreignKeys: [], exclusions: [], triggers: [], appendOnly: false, provenance: [], ...change,
});
export const schemaOf = (...tables: readonly TablePlan[]): SchemaPlan => ({ tables, frameworkTables: [], views: [], sequences: [] });
export const SCHEMA = schemaOf(tableOf(staff), tableOf(loan));

export interface Given { readonly roles: readonly Role[]; readonly aggregates: readonly Aggregate[]; /** The aggregates that the access is planned for, when they are others. */ readonly guarded: readonly Aggregate[] | null; readonly schema: SchemaPlan; readonly access: (made: AccessPlan) => AccessPlan; readonly tables: readonly TableDecl[] }
const GIVEN: Given = { roles: [librarian, clerk, member], aggregates: [staff, loan], guarded: null, schema: SCHEMA, access: (made) => made, tables: [] };
export const specWith = (queries: readonly Query[], { roles, aggregates, tables }: Pick<Given, "roles" | "aggregates" | "tables"> = GIVEN): CompleteSpec => ({ ...specOf(roles, aggregates, tables), queries: { state: "loaded", value: queries } });
/** The same thing, that nobody can change. A spec leads back to itself, so each part is taken once. */
const frozen = <T>(whole: T): T => {
  const known = new Set<unknown>();
  const freeze = (part: unknown): void => {
    if (typeof part !== "object" || part === null || known.has(part)) return;
    known.add(Object.freeze(part));
    Object.values(part).forEach(freeze);
  };
  freeze(whole);
  return whole;
};
export const lowered = (queries: readonly Query[], change: Partial<Given> = {}): Lowered<QueryPlans> => {
  const given = { ...GIVEN, ...change };
  const spec = specWith(queries, given);
  return planQueries(frozen(spec), frozen(given.access(planned(specWith([], { ...given, aggregates: given.guarded ?? given.aggregates })).plan)), frozen(given.schema));
};
/** The plan of one list that has no problem. */
export const listOf = (change: Partial<Query> = {}, given: Partial<Given> = {}): QueryPlan => {
  const { plan: { queries: [list] }, problems } = lowered([query("open_loans", change)], given);
  if (problems.length > 0 || list === undefined) throw new Error(JSON.stringify(problems));
  return list;
};
export const seen = (problems: readonly LoweringProblem[]): readonly (readonly [string, string, string])[] => problems.map(({ id: check, subject, at: { file, pointer } }) => [check, `${subject.kind}:${subject.id}`, `${file}#${pointer ?? ""}`]);
export { aggregate, at, borrower, clerk, dueAt, entityOf, expr, field, librarian, machine, member, pages, read, reads, ref, staff, status };
