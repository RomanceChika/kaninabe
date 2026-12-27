import { describe, expect, it } from "vitest";
import { idOf } from "@kaninabe/plan";
import type { AccessPlan, SchemaPlan } from "@kaninabe/plan";
import type { Query, SpecExpr } from "@kaninabe/spec/model";
import { aggregate, borrower, clerk, column, dueAt, entityOf, expr, field, filter, id, librarian, listOf, loan, lowered, machine, pages, query, read, reads, ref, schemaOf, SCHEMA, staff, status, tableOf } from "./library.ts";
import type { Given } from "./library.ts";

// C-28a, arch/v3/interfaces.md section 14: what no list is made of. Everything here stops, because a list that leaves a part out would show more than the document says.

const misordered = (change: Partial<Query>, given: Partial<Given> = {}): (() => unknown) => () => lowered([query("open_loans", change)], given);
const saidBy = (run: () => unknown): string | null => {
  try {
    run();
    return null;
  } catch (error) {
    return String(error);
  }
};
/** What stops a list that is given a part at a time stops, in the same words, the same list with `paging: none` (PQ-013). Only what the order names is another matter. */
const stops = (change: Partial<Query>, given: Partial<Given> = {}): (() => unknown) => () => {
  const said = saidBy(misordered(change, given));
  if (said !== saidBy(misordered({ paging: "none", ...change }, given))) throw new Error("a list of every row is treated in another way");
  if (said !== null) throw new Error(said);
};
const outside = <T>(text: string): T => JSON.parse(JSON.stringify(text));
const byId: Query["sort"] = [{ field: ref(id), direction: "asc" }];
/** A field of the same name and the same type, that is not the one of the loan. */
const twin = { ...pages };

describe("a kind of query that is not planned", () => {
  it.each<readonly [string, Partial<Query>]>([
    ["via", { via: "privileged" }], ["via", { via: "privileged", scopeCondition: filter("pages > 1") }], ["via", { via: outside("view") }],
    ["returns", { returns: "one" }], ["returns", { returns: outside("some") }],
    ["params", { params: [{ name: "shelf", kind: "text" }] }], ["scopeCondition", { scopeCondition: filter("pages > 1") }],
    ["includes", { includes: [{ name: "borrower", hop: { from: "loan", via: "borrower_id", to: "staff" }, columns: [] }] }],
    ["includes", { includes: [{ name: "borrower", hop: { from: "loan", via: "borrower_id", to: "staff" }, columns: [ref(pages)] }] }],
    ["boundedBy", { boundedBy: "a shelf holds few" }], ["boundedBy", { boundedBy: "" }], ["boundedBy", { boundedBy: "a shelf holds few", paging: "none" }], ["boundedBy", { boundedBy: "", paging: "none" }],
    ["paging", { paging: outside("page") }],
  ])("PQ-005 the part %s stops: %j", (part, change) => {
    expect(stops(change)).toThrow(`\`${part}\``);
  });
  it("PQ-005 the kinds that are not planned stop, whether a list beside them is or not", () => {
    expect(() => lowered([query("fine"), query("odd", { via: "privileged" })])).toThrow("the query odd has a `via`");
    expect(() => lowered([query("odd", { returns: "one" }), query("fine")])).toThrow("the query odd has a `returns`");
  });
  it("PQ-005 control: with none of them the list is planned", () => {
    expect(listOf().id).toBe("open_loans");
  });
});

describe("the place of a list", () => {
  const twice = (name: string): SchemaPlan => schemaOf(...SCHEMA.tables, tableOf(loan, { name: { schema: "base", name: column(name).name } }));
  const withAccess = (change: (tables: AccessPlan["tables"]) => AccessPlan["tables"]): Partial<Given> => ({ access: (made) => ({ ...made, tables: change(made.tables) }) });
  it("PQ-006 two queries of one id stop", () => {
    expect(() => lowered([query("a"), query("b"), query("a", { for: [ref(clerk)] })])).toThrow("two queries have one id");
    expect(() => lowered([query("a"), query("a", { paging: "none" })])).toThrow("two queries have one id");
    expect(() => lowered([query("a", { paging: "none" }), query("a", { paging: "none" })])).toThrow("two queries have one id");
  });
  it("PQ-006 control: two queries that differ only in their id are two lists", () => {
    expect(lowered([query("a"), query("b")]).plan.queries.map((list) => list.id)).toStrictEqual(["a", "b"]);
  });
  it("PQ-006 an aggregate that the spec does not hold stops, also one that looks the same", () => {
    expect(stops({ aggregate: ref({ ...loan }) })).toThrow("does not hold");
  });
  it.each<readonly [string, SchemaPlan]>([
    ["no table of the loans", schemaOf(tableOf(staff))], ["two of them", twice("old_loans")], ["one of another schema", schemaOf(tableOf(loan, { name: { schema: "exposed", name: column("loans").name } }))],
    ["one that is the one of the staff", schemaOf(tableOf(loan, { name: { schema: "base", name: column("staff_members").name } }))], ["one of no aggregate", schemaOf(tableOf(loan, { aggregate: null }))],
    ["one among those of the framework", { ...schemaOf(tableOf(staff)), frameworkTables: [tableOf(loan)] }],
  ])("PQ-006 a plan of the tables with %s stops", (_what, schema) => {
    expect(stops({}, { schema })).toThrow("the table of loan is");
  });
  it("PQ-006 an access plan with no entry of the table, or two, or one of another schema, stops", () => {
    expect(stops({}, withAccess((tables) => tables.slice(0, 1)))).toThrow("the access to loans is planned nowhere");
    expect(stops({}, { schema: schemaOf(tableOf(loan, { name: { schema: "base", name: column("old_loans").name } })) })).toThrow("the access to old_loans is planned nowhere");
    expect(stops({}, withAccess((tables) => [...tables, ...tables.slice(1)]))).toThrow("the access to loans is planned twice");
    expect(stops({}, withAccess((tables) => tables.map((one) => ({ ...one, table: { ...one.table, schema: "exposed" as const } }))))).toThrow("the table of loan is not the one");
  });
  it("PQ-006 a table that a second aggregate has too stops, because its policies let rows through as well", () => {
    const shelf = aggregate("shelf", "loans", reads(read("shelf_read")));
    expect(stops({}, { aggregates: [staff, loan, shelf] })).toThrow("the access to loans is planned twice");
  });
  it("PQ-006 a field without its column, or with two, stops wherever the query names it", () => {
    const columns = (change: (all: ReturnType<typeof tableOf>["columns"]) => ReturnType<typeof tableOf>["columns"]): Partial<Given> => ({ schema: schemaOf(tableOf(loan, { columns: change(tableOf(loan).columns) })) });
    const without = columns((all) => all.filter(({ field: name }) => name !== "pages"));
    const double = columns((all) => [...all, column("pages")]);
    for (const [given, message] of [[without, "the column of loan.pages is planned nowhere"], [double, "the column of loan.pages is planned twice"]] as const) {
      expect(stops({ columns: [ref(id), ref(pages)], sort: byId }, given)).toThrow(message);
      expect(stops({ where: [filter("pages > 1")] }, given)).toThrow(message);
      expect(listOf({}, given).id).toBe("open_loans");
    }
  });
});

describe("the readers of a list", () => {
  it("PQ-007 no reader, a reader twice, and a role that the spec does not hold stop", () => {
    expect(stops({ for: [] })).toThrow("`for`");
    expect(stops({ for: [ref(librarian), ref(clerk), ref(librarian)] })).toThrow("`for`");
    expect(stops({ for: [ref(librarian), ref({ ...librarian, id: "guest" })] })).toThrow("a role that the spec does not hold");
    expect(stops({ for: [ref({ ...librarian })] })).toThrow("a role that the spec does not hold");
    expect(stops({ for: [ref({ ...librarian, id: "guest" }), ref(librarian)] })).toThrow("a role that the spec does not hold");
    expect(stops({ for: [ref(librarian), ref({ ...librarian })] })).toThrow("`for`");
  });
  it("PQ-007 control: two readers of the spec are planned", () => {
    expect(listOf({ for: [ref(librarian), ref(clerk)] }).forRoles).toStrictEqual(["librarian", "clerk"]);
  });
  const hiding = (role: string): Partial<Given> => ({ access: (made) => ({ ...made, tables: made.tables.map((one) => ({ ...one, reads: one.reads.map((rule) => (rule.role === role ? { ...rule, hidden: [column("pages").name] } : rule)) })) }) });
  it("PQ-008 a hidden field stops, for a role in `for` and for one that is not, and whether the list shows it or not", () => {
    expect(stops({}, hiding("librarian"))).toThrow("hides a field");
    expect(stops({}, hiding("clerk"))).toThrow("hides a field");
    expect(stops({ columns: [ref(id), ref(pages)], sort: byId }, hiding("clerk"))).toThrow("hides a field");
  });
  it("PQ-008 a hidden field stops also under a condition, in a rule for some rows, in the document, and at the column of the table", () => {
    const own = (rule: { readonly scope?: "own" | "context" | "none"; readonly when?: SpecExpr }): Partial<Given> => ({
      aggregates: [staff, { ...loan, ...reads(read("r"), read("s", { by: [ref(clerk)], hidden: [ref(pages)], ...rule })) }], guarded: [staff, loan],
    });
    for (const rule of [{}, { scope: "own" }, { scope: "context" }, { scope: "none" }, { when: expr("pages > 1", "reads_when") }] as const) {
      const given = own(rule);
      expect(stops({ aggregate: ref(given.aggregates?.[1] ?? loan) }, given)).toThrow("hides a field");
    }
    const conditional = [staff, { ...loan, ...reads(read("r"), read("s", { by: [ref(clerk)], when: expr("pages > 1", "reads_when") })) }];
    expect(stops({}, { ...hiding("clerk"), guarded: conditional })).toThrow("hides a field");
    expect(stops({}, { access: (made) => ({ ...made, tables: made.tables.map((one) => ({ ...one, reads: one.reads.map((rule) => (rule.role === "clerk" ? { ...rule, scope: "own" as const, hidden: [column("pages").name] } : rule)) })) }) })).toThrow("hides a field");
    const hidden = { schema: schemaOf(tableOf(loan, { columns: tableOf(loan).columns.map((one) => (one.field === "pages" ? { ...one, hiddenBy: [idOf("rule", "loan_read")] } : one)) })) };
    expect(stops({}, hidden)).toThrow("hides a field");
  });
  it("PQ-008 control: a rule of another table that hides a field stops nothing", () => {
    expect(listOf({}, { access: (made) => ({ ...made, tables: made.tables.map((one) => (one.aggregate === "staff" ? { ...one, reads: (made.tables[1]?.reads ?? []).map((rule) => ({ ...rule, hidden: [column("title").name] })) } : one)) }) }).id).toBe("open_loans");
  });
});

describe("the columns and the order", () => {
  it("PQ-009 a column twice, and a field of another aggregate, stop", () => {
    expect(stops({ columns: [ref(id), ref(status), ref(dueAt), ref(status)] })).toThrow("`columns`");
    expect(stops({ columns: [ref(id), ref(twin)], sort: byId })).toThrow("loan does not hold the field pages");
    expect(stops({ columns: [ref(id), ref(pages), ref(twin)], sort: byId })).toThrow("`columns`");
  });
  it("PQ-009 control: any column of the loan is planned, in the order of the list", () => {
    expect(listOf({ columns: [ref(status), ref(pages), ref(id)], sort: byId }).columns.map((one) => one.field)).toStrictEqual(["status", "pages", "id"]);
  });
  it("PQ-009 a state column without its machine stops", () => {
    const other = field("status", { kind: "state", machine: "loan" });
    for (const machines of [[], [machine([], { name: "shelf" })], [machine([], { field: other })], [machine([]), machine([])]]) {
      const target = aggregate("loan", "loans", { ...reads(read("r")), entity: loan.entity, machines });
      expect(stops({ aggregate: ref(target) }, { aggregates: [staff, target], guarded: [staff, loan] })).toThrow("the machine of loan.status");
    }
  });
  it.each<readonly [string, Query["sort"]]>([
    ["is not there", []], ["has no `id` at its end", [{ field: ref(id), direction: "asc" }, { field: ref(dueAt), direction: "asc" }]], ["has no `id`", [{ field: ref(dueAt), direction: "asc" }]],
    ["has no `id` at the end of three", [{ field: ref(dueAt), direction: "asc" }, { field: ref(id), direction: "asc" }, { field: ref(status), direction: "asc" }]],
    ["names a field twice", [{ field: ref(id), direction: "asc" }, { field: ref(id), direction: "desc" }]], ["names a field twice before `id`", [{ field: ref(dueAt), direction: "asc" }, { field: ref(dueAt), direction: "desc" }, { field: ref(id), direction: "asc" }]],
    ["names a field that is not shown", [{ field: ref(pages), direction: "asc" }, { field: ref(id), direction: "asc" }]], ["names a field that only looks like a shown one", [{ field: ref({ ...dueAt }), direction: "asc" }, { field: ref(id), direction: "asc" }]],
  ])("PQ-010 an order that %s stops", (_what, sort) => {
    expect(misordered({ sort })).toThrow("open_loans");
  });
  it("PQ-010 a list that does not show its `id` stops, whatever stands before it in the order", () => {
    expect(misordered({ columns: [ref(dueAt)] })).toThrow("is ordered by a field that it does not show");
    expect(misordered({ columns: [ref(dueAt)], sort: byId })).toThrow("is ordered by a field that it does not show");
    expect(misordered({ sort: [{ field: ref(dueAt), direction: "asc" }, { field: ref({ ...dueAt }), direction: "asc" }, ...byId] })).toThrow("names a field twice");
  });
  it("PQ-010 control: an order of shown fields that ends with `id` is planned", () => {
    expect([listOf({ sort: byId }).orderBy.length, listOf().orderBy.length]).toStrictEqual([1, 2]);
  });
  it("PQ-010 control: a state, and a field that a document may leave out but the column never does, are an order", () => {
    const optional = { ...pages, required: false };
    const target = { ...loan, entity: entityOf("loan", [status, optional]) };
    const sort = [status, optional, target.entity.fields[0] ?? id].map((one) => ({ field: ref(one), direction: "asc" as const }));
    const list = listOf({ aggregate: ref(target), columns: sort.map((one) => one.field), sort }, { aggregates: [staff, target], schema: schemaOf(tableOf(target)) });
    expect(list.orderBy.map((one) => [one.column, one.type])).toStrictEqual([["status", "text"], ["pages", "integer"], ["id", "uuid"]]);
  });
  it("PQ-010 a key that can be null, or of a type without an order, stops", () => {
    const but = (name: string, change: Parameters<typeof column>[1]): Partial<Given> => ({ schema: schemaOf(tableOf(loan, { columns: tableOf(loan).columns.map((one) => (one.field === name ? { ...one, ...change } : one)) })) });
    for (const change of [{ nullable: true }, { type: { array: "uuid" } }, { type: { range: "tstzrange" } }, { type: { rowOf: { schema: "base", name: column("loans").name } } }] as const) {
      expect(misordered({}, but("due_at", change))).toThrow("is ordered by due_at");
      expect(misordered({}, but("id", change))).toThrow("is ordered by id");
      expect(misordered({ sort: byId }, but("id", change))).toThrow("is ordered by id");
      expect(listOf({ sort: byId }, but("due_at", change)).orderBy).toHaveLength(1);
    }
  });
});

describe("a condition that is not planned", () => {
  const reach = expr("book.is_open == true", "query_filter", { "book.is_open": { kind: "boolean", nullable: false, resolved: { root: "row", hops: [{ from: "loan", via: "book_id", to: "book" }], field: pages } } });
  const foreign = expr("pages > 1", "query_filter", { pages: { kind: "integer", nullable: false, resolved: { root: "row", hops: [], field: twin } } });
  const MORE = "asks for more than the row";
  it.each<readonly [string, string, SpecExpr]>([
    ["over a reference", "over a reference", reach], ["of a field of another aggregate", "loan does not hold the field pages", foreign], ["of the actor", MORE, filter("actor.desk == front")], ["of the id of the actor", MORE, filter("borrower_id == actor.id")], ["of the time", MORE, filter("due_at < now")],
    ["with such a path under `not`", MORE, filter("not (due_at < now)")], ["with such a path before `in`", MORE, filter("actor.desk in [front]")], ["with one such path at its end", MORE, filter("pages > 1 and (status == on_loan or due_at < now)")], ["that was checked for a read rule", "checked as `reads_when`", expr("pages > 1", "reads_when")], ["that was checked for an event", "checked as `guard`", expr("pages > 1", "guard")],
  ])("PQ-011 a condition %s stops", (_what, message, condition) => {
    expect(stops({ where: [condition] })).toThrow(message);
    expect(stops({ where: [filter("pages > 1"), condition] })).toThrow(message);
  });
  it("PQ-011 an expression of every other position stops", () => {
    const others = ["formal", "guard", "when", "reads_when", "binding", "precondition", "index_where"] as const;
    for (const position of others) expect(stops({ where: [{ ...filter("pages > 1"), position }] })).toThrow(`checked as \`${position}\``);
  });
  it("PQ-011 a condition of a later list that is not planned stops the plan of all of them", () => {
    expect(() => lowered([query("a", { where: [filter("pages > 1")] }), query("b", { where: [filter("due_at < now")] })])).toThrow("a condition of the query b asks for more than the row");
  });
  it("PQ-011 control: a condition of the row is planned, and a field called `now` is a field", () => {
    const now = field("now", { kind: "scalar", value: "integer" });
    const target = { ...loan, entity: entityOf("loan", [status, borrower, dueAt, pages, now]) };
    const [key] = target.entity.fields;
    if (key === undefined) throw new Error("no id");
    const own = expr("now > 1", "query_filter", { now: { kind: "integer", nullable: false, resolved: { root: "row", hops: [], field: now } } });
    const list = listOf({ aggregate: ref(target), columns: [ref(key)], sort: [{ field: ref(key), direction: "asc" }], where: [own, filter("pages > 1")] }, { aggregates: [staff, target], schema: schemaOf(tableOf(target)) });
    expect(list.where.map(({ bind }) => Object.values(bind))).toStrictEqual([[{ k: "column", row: "target", column: "now" }], [{ k: "column", row: "target", column: "pages" }]]);
  });
});
