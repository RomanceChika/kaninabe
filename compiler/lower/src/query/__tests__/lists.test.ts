import { describe, expect, it } from "vitest";
import { aggregate, at, borrower, clerk, column, dueAt, entityOf, expr, field, filter, id, librarian, listOf, loan, lowered, machine, member, pages, query, read, reads, ref, schemaOf, staff, status, tableOf, title } from "./library.ts";

// C-28a, arch/v3/interfaces.md section 14: what a list reads, in which order, and who may ask for it.

const table = <T>(entries: Readonly<Record<string, T>>): Readonly<Record<string, T>> => Object.assign(Object.create(null), entries);
const loansWith = (name: string, change: Parameters<typeof column>[1]): ReturnType<typeof schemaOf> => schemaOf(tableOf(staff), tableOf(loan, { columns: tableOf(loan).columns.map((one) => (one.field === name ? { ...one, ...change } : one)) }));

describe("a list", () => {
  it("PQ-001 is one plan with every part, of the table in the base schema", () => {
    expect(listOf({ for: [ref(clerk), ref(librarian)], where: [filter("status == on_loan")] })).toStrictEqual({
      id: "open_loans", fn: { key: "exposed.list_open_loans(text[])", name: { schema: "exposed", name: "list_open_loans" }, args: [{ array: "text" }], executors: ["authenticated"] },
      aggregate: "loan", source: { schema: "base", name: "loans" }, via: "rls", returns: "many", forRoles: ["clerk", "librarian"], params: [], scopeCondition: null, includes: [],
      where: [{ ast: { kind: "compare", path: "status", op: "==", rhs: { kind: "symbol", value: "on_loan" }, span: { offset: 0, length: 17 } }, bind: table({ status: { k: "column", row: "target", column: "status" } }), kinds: table({ status: "enum" }), source: "status == on_loan" }],
      columns: [
        { path: "id", column: "id", field: "id", nullable: false, kind: "ref", machine: null },
        { path: "status", column: "status", field: "status", nullable: false, kind: "enum", machine: "loan" },
        { path: "due_at", column: "due_at", field: "due_at", nullable: false, kind: "datetime", machine: null },
      ],
      orderBy: [{ column: "due_at", direction: "asc", type: "timestamp with time zone" }, { column: "id", direction: "desc", type: "uuid" }],
      paging: { kind: "cursor", limit: 50 }, origin: at("queries.open_loans"),
    });
  });

  it("PQ-001 the name of the table is the one of the plans, and a role is known by its id and not by its label", () => {
    const named = { ...librarian, label: "The librarian" };
    const other = { ...loan, table: "loans_of_the_document" };
    const list = listOf({ aggregate: ref(other), for: [ref(named)] }, { roles: [named, clerk, member], aggregates: [staff, other], guarded: [staff, { ...loan, ...reads(read("r", { by: [ref(named)] })) }] });
    expect([list.source, list.forRoles]).toStrictEqual([{ schema: "base", name: "loans" }, ["librarian"]]);
  });
  it("PQ-001 nothing is cut off a long list", () => {
    const columns = [id, title, status, borrower, dueAt, pages].map((one) => ref(one));
    const order = [pages, dueAt, title, id].map((one) => ({ field: ref(one), direction: "asc" as const }));
    const guarded = [staff, { ...loan, ...reads(read("r", { by: [ref(librarian), ref(clerk), ref(member)] })) }];
    const list = listOf({ columns, sort: order, for: [ref(member), ref(clerk), ref(librarian)], where: ["pages > 1", "pages > 2", "pages > 3", "pages > 4"].map((one) => filter(one)) }, { guarded });
    expect(list.columns.map((one) => one.field)).toStrictEqual(["id", "title", "status", "borrower_id", "due_at", "pages"]);
    expect(list.orderBy.map((one) => one.column)).toStrictEqual(["pages", "due_at", "title", "id"]);
    expect([list.forRoles, list.where.map(({ source }) => source)]).toStrictEqual([["member", "clerk", "librarian"], ["pages > 1", "pages > 2", "pages > 3", "pages > 4"]]);
  });
  it("PQ-001 the lists stand in the order of the spec, each with its own table, readers and condition", () => {
    const [key] = staff.entity.fields;
    if (key === undefined) throw new Error("no id");
    const people = aggregate("staff", "staff_members", { isActor: true, entity: staff.entity, ...reads(read("staff_read", { by: [ref(member)] })) });
    const roles = [librarian, clerk, member].map((role) => (role.claim === null ? role : { ...role, claim: { ...role.claim, aggregate: ref(people) } }));
    const [own, , everyone] = roles;
    if (own === undefined || everyone === undefined) throw new Error("no role");
    const books = { ...loan, ...reads(read("loan_read", { by: [ref(own)] })) };
    const one = (name: string, source: string): ReturnType<typeof query> => query(name, { aggregate: ref(books), for: [ref(own)], where: [filter(source)], columns: [ref(id), ref(dueAt)] });
    const other = query("people", { aggregate: ref(people), for: [ref(everyone)], columns: [ref(key)], sort: [{ field: ref(key), direction: "asc" }] });
    const { plan, problems } = lowered([one("b", "pages > 1"), other, one("a", "pages > 2")], { aggregates: [people, books], roles });
    expect(problems).toStrictEqual([]);
    expect(plan.queries.map(({ id: name, fn, source, aggregate: of, forRoles, where }) => [name, fn.key, source.name, of, forRoles, where.map(({ source: text }) => text)])).toStrictEqual([
      ["b", "exposed.list_b(text[])", "loans", "loan", ["librarian"], ["pages > 1"]], ["people", "exposed.list_people(text[])", "staff_members", "staff", ["member"], []], ["a", "exposed.list_a(text[])", "loans", "loan", ["librarian"], ["pages > 2"]],
    ]);
  });
  it("PQ-001 control: a specification without queries has no list", () => {
    expect(lowered([])).toStrictEqual({ plan: { queries: [] }, problems: [] });
  });
});

describe("a column", () => {
  it("PQ-002 the name and whether it can be null come from the table, not from the field", () => {
    const columns = [ref(pages), ref(id)];
    expect(listOf({ columns, sort: [{ field: ref(id), direction: "asc" }] }, { schema: loansWith("pages", { nullable: true, name: column("page_count").name }) }).columns).toStrictEqual([
      { path: "pages", column: "page_count", field: "pages", nullable: true, kind: "integer", machine: null }, { path: "id", column: "id", field: "id", nullable: false, kind: "ref", machine: null },
    ]);
  });
  it("PQ-002 control: the field that need not be written is no column that can be null", () => {
    const loose = { ...pages, required: false };
    const target = { ...loan, entity: entityOf("loan", [status, borrower, dueAt, loose]) };
    const [key] = target.entity.fields;
    if (key === undefined) throw new Error("no id");
    const list = listOf({ aggregate: ref(target), columns: [ref(loose), ref(key)], sort: [{ field: ref(key), direction: "asc" }] }, { aggregates: [staff, target] });
    expect(list.columns.map(({ nullable }) => nullable)).toStrictEqual([false, false]);
  });
  it("PQ-002 every kind of a field has its kind of a value", () => {
    const fields = [field("tags", { kind: "ref_set", to: "staff" }), field("shelf", { kind: "enum", values: ["a"] }), field("day", { kind: "scalar", value: "date" }), field("open", { kind: "scalar", value: "boolean" }), borrower, status];
    const target = { ...loan, entity: entityOf("loan", fields) };
    const [key] = target.entity.fields;
    if (key === undefined) throw new Error("no id");
    const list = listOf({ aggregate: ref(target), columns: [...fields.map((one) => ref(one)), ref(key)], sort: [{ field: ref(key), direction: "asc" }] }, { aggregates: [staff, target], schema: schemaOf(tableOf(target)) });
    expect(list.columns.map(({ kind, machine: of }) => [kind, of])).toStrictEqual([["ref_set", null], ["enum", null], ["date", null], ["boolean", null], ["ref", null], ["enum", "loan"], ["ref", null]]);
  });
  it("PQ-002 a column is found by the field that it is planned for, not by its own name", () => {
    const other: Readonly<Record<string, string>> = { pages: "due_at", due_at: "pages" };
    const schema = schemaOf(tableOf(loan, { columns: tableOf(loan).columns.map((one) => ({ ...one, name: column(other[one.field ?? ""] ?? one.name).name })) }));
    expect(listOf({ columns: [ref(id), ref(pages)], sort: [{ field: ref(id), direction: "asc" }] }, { schema }).columns.map(({ field, column: name }) => [field, name])).toStrictEqual([["id", "id"], ["pages", "due_at"]]);
  });
  it("PQ-002 a text and a decimal are what they are", () => {
    const price = field("price", { kind: "scalar", value: "decimal" });
    const target = { ...loan, entity: entityOf("loan", [status, price]) };
    const [key, name] = target.entity.fields;
    if (key === undefined || name === undefined) throw new Error("no id and no title");
    const list = listOf({ aggregate: ref(target), columns: [ref(price), ref(name), ref(key)], sort: [{ field: ref(key), direction: "asc" }] }, { aggregates: [staff, target], schema: schemaOf(tableOf(target)) });
    expect(list.columns.map(({ kind }) => kind)).toStrictEqual(["decimal", "text", "ref"]);
  });
  it("PQ-002 of two machines, a state column names its own", () => {
    const shelf = field("shelf_state", { kind: "state", machine: "shelf" });
    const target = { ...loan, entity: entityOf("loan", [status, shelf]), machines: [machine([], { name: "shelf", field: shelf }), machine([])] };
    const [key] = target.entity.fields;
    if (key === undefined) throw new Error("no id");
    const list = listOf({ aggregate: ref(target), columns: [ref(status), ref(shelf), ref(key)], sort: [{ field: ref(key), direction: "asc" }] }, { aggregates: [staff, target], schema: schemaOf(tableOf(target)) });
    expect(list.columns.map(({ machine: of }) => of)).toStrictEqual(["loan", "shelf", null]);
  });
});

describe("the order and the conditions", () => {
  it("PQ-003 the type and the name of a key come from the table", () => {
    const { orderBy } = listOf({}, { schema: loansWith("due_at", { type: "date", name: column("due_day").name }) });
    expect(orderBy).toStrictEqual([{ column: "due_day", direction: "asc", type: "date" }, { column: "id", direction: "desc", type: "uuid" }]);
  });
  it("PQ-003 control: another direction, and nothing else, gives another order", () => {
    const { orderBy, ...rest } = listOf({ sort: [{ field: ref(dueAt), direction: "desc" }, { field: ref(id), direction: "desc" }] });
    const { orderBy: before, ...same } = listOf();
    expect([orderBy.map(({ direction }) => direction), before.map(({ direction }) => direction), rest]).toStrictEqual([["desc", "desc"], ["asc", "desc"], same]);
  });
  it("PQ-004 every condition stays, in its order, and names the column of the table", () => {
    const { where } = listOf({ where: [filter("pages > 1 and status == on_loan"), filter("pages < 9")] }, { schema: loansWith("pages", { name: column("page_count").name }) });
    expect(where.map(({ source, bind }) => [source, Object.entries(bind)])).toStrictEqual([
      ["pages > 1 and status == on_loan", [["pages", { k: "column", row: "target", column: "page_count" }], ["status", { k: "column", row: "target", column: "status" }]]],
      ["pages < 9", [["pages", { k: "column", row: "target", column: "page_count" }]]],
    ]);
  });
  it("PQ-004 a text of the document stays a value, whatever stands in it", () => {
    const text = "it's; drop table loans; --";
    const own = expr("title == 'it''s; drop table loans; --'", "query_filter", { title: { kind: "text", nullable: false, resolved: { root: "row", hops: [], field: title } } });
    expect(listOf({ where: [own] }).where.map(({ ast, bind }) => [ast, Object.entries(bind)])).toStrictEqual([
      [{ kind: "compare", path: "title", op: "==", rhs: { kind: "text", value: text }, span: { offset: 0, length: 38 } }, [["title", { k: "column", row: "target", column: "title" }]]],
    ]);
  });
  it("PQ-004 control: a list without a condition has none", () => {
    expect(listOf().where).toStrictEqual([]);
  });
});
