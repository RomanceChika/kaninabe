import { describe, expect, it } from "vitest";
import * as entry from "@kaninabe/lower/query";
import { planAccess } from "@kaninabe/lower/access";
import { idOf } from "@kaninabe/plan";
import type { TablePlan } from "@kaninabe/plan";
import type { Query, TableDecl } from "@kaninabe/spec/model";
import { PROFILE, tableDecl } from "../../access/__tests__/library.ts";
import { at, clerk, column, expr, filter, id, librarian, loan, lowered, member, pages, query, read, reads, ref, SCHEMA, schemaOf, seen, specWith, staff, tableOf } from "./library.ts";
import type { Given } from "./library.ts";

// C-28a, arch/v3/interfaces.md section 14: what whoever writes the document is told, and what the whole plan keeps.

type Made = TableDecl["migrations"][number]["of"];
const declared = (table: string, ...of: readonly Made[]): TableDecl => ({ ...tableDecl(table, null, table === "loans" ? loan : staff), migrations: of.map((one, index) => ({ file: `${index}.sql`, of: one, origin: at(`${table}.${index}`) })) });
const list = (name: string): Made => ({ kind: "function", name, shape: "list" });
const move = (name: string): Made => ({ kind: "function", name, shape: "transition" });
const all: Partial<Query> = { paging: "none" };

describe("PQ1", () => {
  it("PQ-012 every role of `for` that no read rule of the table names is reported once, and the list stays", () => {
    const { plan, problems } = lowered([query("open_loans", { for: [ref(member), ref(librarian)] }), query("mine", { for: [ref(member)] })]);
    expect(seen(problems)).toStrictEqual([["PQ1", "query:open_loans", "docs/specs/domain/loan.md#queries.open_loans"], ["PQ1", "query:mine", "docs/specs/domain/loan.md#queries.mine"]]);
    expect(problems[0]).toMatchObject({ class: "invalid", message: "No read rule of `loan` shows rows to `member`.", fix: "Write a read rule that shows rows to the role, or take it out of `for`." });
    expect(plan.queries.map(({ id: name, forRoles }) => [name, forRoles])).toStrictEqual([["open_loans", ["member", "librarian"]], ["mine", ["member"]]]);
  });
  it("PQ-012 two such roles of one query are two findings, each with its own role, and no part of a name is a name", () => {
    const admin = { ...clerk, id: "clerk_admin" };
    const guarded = [staff, { ...loan, ...reads(read("r", { by: [ref(admin)] })) }];
    const { problems } = lowered([query("open_loans", { for: [ref(admin), ref(member), ref(clerk)] })], { roles: [librarian, clerk, member, admin], guarded });
    expect(problems.map(({ id: check, message }) => [check, message])).toStrictEqual([["PQ1", "No read rule of `loan` shows rows to `member`."], ["PQ1", "No read rule of `loan` shows rows to `clerk`."]]);
  });
  it("PQ-012 control: a rule with a condition, or for some rows, names its role as well", () => {
    const guarded = [staff, { ...loan, ...reads(read("r", { by: [ref(member)], when: expr("pages > 1", "reads_when") })) }];
    const own: Partial<Given> = { guarded, access: (made) => ({ ...made, tables: made.tables.map((one) => ({ ...one, reads: one.reads.map((rule) => ({ ...rule, scope: "own" as const })) })) }) };
    for (const given of [{ guarded }, own]) expect(lowered([query("mine", { for: [ref(member)] })], given).problems).toStrictEqual([]);
  });
  it("PQ-012 a rule of another table names nobody here", () => {
    const { problems } = lowered([query("open_loans", { for: [ref(clerk)] })], { access: (made) => ({ ...made, tables: made.tables.map((one, index) => ({ ...one, reads: (made.tables[1]?.reads ?? []).filter(({ role }) => (role === "clerk") === (index === 0)) })) }) });
    expect(problems.map((problem) => problem.id)).toStrictEqual(["PQ1"]);
  });
  it("PQ-012 a rule that shows no rows names nobody, whatever the document writes", () => {
    const target = { ...loan, ...reads(read("r"), read("s", { by: [ref(member)], scope: "none" })) };
    const { problems } = lowered([query("mine", { aggregate: ref(target), for: [ref(member)] })], { aggregates: [staff, target] });
    expect(problems.map(({ id: check, message }) => [check, message])).toStrictEqual([["PQ1", "No read rule of `loan` shows rows to `member`."]]);
  });
  it("PQ-012 control: roles that the rules name are not reported", () => {
    expect(lowered([query("open_loans", { for: [ref(clerk), ref(librarian)] })]).problems).toStrictEqual([]);
  });
});

describe("PQ2", () => {
  it("PQ-013 a list of every row is reported and left out, and the others stay", () => {
    const { plan, problems } = lowered([query("a"), query("b", all), query("c")]);
    expect(seen(problems)).toStrictEqual([["PQ2", "query:b", "docs/specs/domain/loan.md#queries.b"]]);
    expect(problems[0]).toMatchObject({ class: "invalid", message: "`b` returns every row and does not say why they are few.", fix: "Write `paging: cursor`." });
    expect(plan.queries.map((one) => one.id)).toStrictEqual(["a", "c"]);
  });
  it("PQ-013 it is left out also with another finding, and its order is not looked at", () => {
    const given = [query("b", { ...all, for: [ref(member)], columns: [], sort: [] }), query("c", { ...all, sort: [{ field: ref({ ...pages }), direction: "asc" }] })];
    expect(() => lowered(given)).not.toThrow();
    const { plan, problems } = lowered(given);
    expect([plan.queries, problems.map((problem) => problem.id)]).toStrictEqual([[], ["PQ1", "PQ2", "PQ2"]]);
  });
  const machineless = { ...loan, machines: [] };
  const others = (change: Partial<TablePlan>): Partial<Given> => ({ schema: schemaOf(tableOf(staff), tableOf(loan, change)) });
  it("PQ-013 a field that only its order names may be without a column, have two, or have one that can be null", () => {
    const { columns } = tableOf(loan);
    const by = { ...all, sort: [{ field: ref(pages), direction: "asc" as const }] };
    for (const made of [columns.filter((one) => one.field !== "pages"), [...columns, column("pages")], columns.map((one) => (one.field === "pages" ? { ...one, nullable: true } : one))]) {
      expect(() => lowered([query("b", by)], others({ columns: made }))).not.toThrow();
      expect(lowered([query("b", by)], others({ columns: made })).problems.map((problem) => problem.id)).toStrictEqual(["PQ2"]);
    }
  });
  it.each<readonly [string, string, Partial<Query>, Partial<Given>]>([
    ["a kind", "`via`", { via: "privileged" }, {}], ["a reader", "`for`", { for: [] }, {}], ["a column", "`columns`", { columns: [ref(id), ref(id)] }, {}], ["a field", "does not hold the field pages", { columns: [ref({ ...pages })] }, {}],
    ["a condition", "asks for more than the row", { where: [filter("due_at < now")] }, {}], ["an aggregate", "an aggregate that the spec does not hold", { aggregate: ref({ ...loan }) }, {}],
    ["a hidden field", "hides a field", {}, { access: (made) => ({ ...made, tables: made.tables.map((one) => ({ ...one, reads: one.reads.map((rule) => ({ ...rule, hidden: [column("pages").name] })) })) }) }],
    ["a table that is nowhere", "the table of loan is planned nowhere", {}, { schema: schemaOf(tableOf(staff)) }], ["a table of another schema", "not the one table of the base schema", {}, others({ name: { schema: "exposed", name: column("loans").name } })],
    ["a table of another aggregate", "not the one table of the base schema", {}, { access: (made) => ({ ...made, tables: made.tables.map((one) => (one.aggregate === "loan" ? { ...one, aggregate: idOf("aggregate", "shelf") } : one)) }) }],
    ["a column that is nowhere", "the column of loan.status is planned nowhere", {}, others({ columns: tableOf(loan).columns.filter((one) => one.field !== "status") })],
    ["a state without its machine", "the machine of loan.status", { aggregate: ref(machineless) }, { aggregates: [staff, machineless], guarded: [staff, loan] }],
  ])("PQ-013 %s that is not planned stops it all the same", (_what, message, change, given) => {
    expect(() => lowered([query("b", { ...all, ...change })], given)).toThrow(message);
  });
  it("PQ-013 control: a list that gives a part at a time is not reported", () => {
    expect(lowered([query("b")]).problems).toStrictEqual([]);
  });
});

describe("the declaration of the function", () => {
  it("PQ-014 a list that is declared for another table is reported at the place of its declaration", () => {
    const { plan, problems } = lowered([query("open_loans")], { tables: [declared("staff_members", { kind: "table" }, list("list_open_loans")), declared("loans", { kind: "table" })] });
    expect([seen(problems), plan.queries.length]).toStrictEqual([[["PQ3", "table:staff_members", "docs/specs/domain/loan.md#staff_members.1"]], 1]);
    expect(problems[0]).toMatchObject({ class: "invalid", message: "The function `list_open_loans` reads `loans` and is declared in the document of `staff_members`.", fix: "Move it to the document of `loans`." });
  });
  it("PQ-015 a list that is declared with another shape is reported", () => {
    const { plan, problems } = lowered([query("a"), query("open_loans")], { tables: [declared("loans", move("list_open_loans"), list("list_a"))] });
    expect([seen(problems), plan.queries.length]).toStrictEqual([[["PQ4", "table:loans", "docs/specs/domain/loan.md#loans.0"]], 2]);
    expect(problems[0]).toMatchObject({ class: "invalid", message: "The function `list_open_loans` reads a list and is declared as `transition`.", fix: "Write `shape: list`." });
  });
  it("PQ-015 both faults are two findings, also for a list that is left out", () => {
    const { problems } = lowered([query("open_loans", all)], { tables: [declared("staff_members", move("list_open_loans"))] });
    expect(problems.map((problem) => problem.id).toSorted()).toStrictEqual(["PQ2", "PQ3", "PQ4"]);
  });
  it("PQ-014 every declaration of every document is looked at, by the name of its table", () => {
    const wrong = list("list_open_loans");
    const { problems } = lowered([query("open_loans")], { tables: [
      declared("loans", { kind: "table" }, wrong, wrong, move("list_open_loans")), { ...declared("staff_members", wrong), handWritten: true }, { ...declared("events", wrong), framework: "domain_events", aggregate: null }, { ...declared("old_loans", wrong), aggregate: ref(loan) },
    ] });
    expect(seen(problems).map(([check, table, place]) => [check, table, place.split("#")[1]])).toStrictEqual([
      ["PQ4", "table:loans", "loans.3"], ["PQ3", "table:staff_members", "staff_members.0"], ["PQ3", "table:events", "events.0"], ["PQ3", "table:old_loans", "old_loans.0"],
    ]);
  });
  it("PQ-015 control: with the shape `list` there is no finding", () => {
    expect(lowered([query("open_loans")], { tables: [declared("loans", list("list_open_loans"))] }).problems).toStrictEqual([]);
  });
  it("PQ-014 control: a list in the document of its table, and a function that is no list of a query, are not reported", () => {
    const tables = [declared("loans", { kind: "table" }, list("list_open_loans")), declared("staff_members", move("open_loans"), move("list_open"), move("list_open_loans_old"), move("LIST_OPEN_LOANS"))];
    expect(lowered([query("open_loans")], { tables }).problems).toStrictEqual([]);
  });
});

describe("a name", () => {
  it("PQ-016 an id that makes no name of a function is reported with its place, and every list is still looked at", () => {
    const { plan, problems } = lowered([query("Open"), query("a".repeat(59)), query("b", all)]);
    expect(problems.map((problem) => [problem.id, problem.at.pointer])).toStrictEqual([["PK1", "queries.Open"], ["PK1", `queries.${"a".repeat(59)}`], ["PQ2", "queries.b"]]);
    expect(plan.queries.map(({ fn }) => fn.name.name)).toStrictEqual(["_", "_"]);
  });
  it.each(["a\"; drop table loans; --", "a'b", "a-b", "a.b", "a b", "a\n", "a\u0000", "貸出"])("PQ-016 the id %j is no part of a name, and nothing is taken out of it", (name) => {
    const { plan, problems } = lowered([query(name)]);
    expect([problems.map((problem) => problem.id), plan.queries.map(({ fn }) => fn.name.name)]).toStrictEqual([["PK1"], ["_"]]);
  });
  it("PQ-016 it is reported also for a list that is left out", () => {
    expect(lowered([query("Open", all)]).problems.map((problem) => problem.id)).toStrictEqual(["PK1", "PQ2"]);
  });
  it("PQ-016 control: 58 characters are the most that fit", () => {
    const { plan, problems } = lowered([query("a".repeat(58))]);
    expect([plan.queries[0]?.fn.name.name.length, problems]).toStrictEqual([63, []]);
  });
});

describe("the whole plan", () => {
  it("PQ-017 what was given stays as it is, and the same again gives the same", () => {
    const given = [query("a", { where: [filter("pages > 1")] }), query("b", all)];
    expect(lowered(given)).toStrictEqual(lowered(given));
    expect(Object.isFrozen(SCHEMA.tables[1]?.columns)).toBe(true);
  });
  it("PQ-017 what was given stays as it is also where it could be changed", () => {
    const spec = specWith([query("a", { where: [filter("pages > 1")] }), query("b", all)], { roles: [librarian, clerk, member], aggregates: [staff, loan], tables: [declared("staff_members", list("list_a"))] });
    const given = structuredClone({ spec, access: planAccess(spec, PROFILE).plan, schema: SCHEMA });
    const before = structuredClone(given);
    entry.planQueries(given.spec, given.access, given.schema);
    expect(given).toStrictEqual(before);
  });
  it("PQ-017 control: another direction gives another plan", () => {
    const sort = (direction: "asc" | "desc"): Partial<Query> => ({ sort: [{ field: ref(id), direction }] });
    expect(lowered([query("a", sort("asc"))])).not.toStrictEqual(lowered([query("a", sort("desc"))]));
  });
  it("PQ-018 `restrict` keeps the lists that the scope names, and `empty` is the plan without any", () => {
    const { plan } = lowered([query("a"), query("b"), query("c")]);
    const only = (kind: "query" | "table", ...ids: readonly string[]): readonly string[] => entry.restrict(plan, { all: false, subjects: ids.map((one) => ({ kind, id: one })) }).queries.map((one) => one.id);
    expect([only("query", "c", "a"), only("query"), only("table", "a"), only("query", "x")]).toStrictEqual([["a", "c"], [], [], []]);
    expect(entry.restrict(plan, { all: true })).toStrictEqual(plan);
    expect(entry.empty()).toStrictEqual(lowered([]).plan);
  });
  it("PQ-018 control: another scope keeps another list", () => {
    const { plan } = lowered([query("a"), query("b")]);
    expect(entry.restrict(plan, { all: false, subjects: [{ kind: "query", id: "b" }] })).not.toStrictEqual(entry.restrict(plan, { all: false, subjects: [{ kind: "query", id: "a" }] }));
  });
  it("PQ-019 the entry point has these names and no other", () => {
    expect(Object.keys(entry).toSorted()).toStrictEqual(["empty", "planQueries", "restrict"]);
  });
  it("PQ-019 control: the maker of one list stays inside", () => {
    expect(Object.keys(entry)).not.toContain("planOf");
  });
  it("PQ-020 a specification that has not chosen queries or tables has no list and no finding", () => {
    const [queries, dataTables] = [{ state: "unselected" }, { state: "unselected" }] as const;
    const given = specWith([query("a")], { roles: [librarian, clerk, member], aggregates: [staff, loan], tables: [declared("staff_members", list("list_a"))] });
    const { plan: access } = planAccess(given, PROFILE);
    for (const unchosen of [{ queries }, { dataTables }]) expect(() => entry.planQueries({ ...given, ...unchosen }, access, SCHEMA)).not.toThrow();
    expect(entry.planQueries({ ...given, queries }, access, SCHEMA)).toStrictEqual({ plan: { queries: [] }, problems: [] });
    expect(entry.planQueries({ ...given, dataTables }, access, SCHEMA)).toMatchObject({ plan: { queries: [{ id: "a" }] }, problems: [] });
  });
  it("PQ-020 control: with both chosen, the list and the finding are there", () => {
    const given = specWith([query("a")], { roles: [librarian, clerk, member], aggregates: [staff, loan], tables: [declared("staff_members", list("list_a"))] });
    const { plan: access } = planAccess(given, PROFILE);
    expect(entry.planQueries(given, access, SCHEMA).problems.map((problem) => problem.id)).toStrictEqual(["PQ3"]);
  });
});
