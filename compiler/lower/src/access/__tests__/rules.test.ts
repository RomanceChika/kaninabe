import type { GuardData } from "@kaninabe/contract/plan";
import type { CondOrConst } from "@kaninabe/plan";
import { describe, expect, it } from "vitest";
import type { Aggregate, Event, ReadRule, SpecExpr } from "@kaninabe/spec/model";
import { aggregate, at, borrower, clerk, desk, entityOf, event, expr, field, librarian, loansOf, lost, machine, member, NO_ACCESS, onLoan, pages, planned, read, reads, ref, returned, role, specOf, state, status } from "./library.ts";

// C-08a, arch/v3/interfaces.md section 13: who may do what, and who sees which row.

const shelfState = field("shelf_state", { kind: "state", machine: "shelf" });
const ALWAYS = { c: "always" };
const everybody = [ref(librarian), ref(clerk), ref(member)];

const sourceOf = (when: CondOrConst): string | null => (when.c === "cond" ? when.cond.source : null);
const limitOf = (guard: GuardData | null): unknown => (guard?.kind === "compare" && guard.rhs.kind === "literal" ? guard.rhs.value : null);

describe("a transition", () => {
  it("PA-007 keeps every part of its event, in the order of the spec", () => {
    const take = event("return_item", { by: [ref(librarian), ref(clerk)], from: [onLoan, lost], recordsActor: [ref(borrower)], recordsTime: [ref(pages)], clears: [ref(pages)], effects: ["mail_borrower", "log_return"] });
    const lose = event("report_lost", { to: lost, by: [] });
    const table = loansOf({ machines: [machine([take, lose]), machine([event("shelve")], { name: "shelf", field: shelfState })], entity: entityOf("loan", [status, shelfState]) });
    const rule = { index: 0, actorBound: [], when: ALWAYS, guard: null, guardSource: null, fields: null };
    expect(table.transitions).toStrictEqual([
      { event: "return_item", machine: "loan", stateColumn: "status", from: ["on_loan", "lost"], to: "returned", rule: { ...rule, id: "return_item", by: ["librarian", "clerk"], effects: ["mail_borrower", "log_return"], origin: at("events.return_item") } },
      { event: "report_lost", machine: "loan", stateColumn: "status", from: ["on_loan"], to: "lost", rule: { ...rule, id: "report_lost", by: [], effects: [], origin: at("events.report_lost") } },
      { event: "shelve", machine: "shelf", stateColumn: "shelf_state", from: ["on_loan"], to: "returned", rule: { ...rule, id: "shelve", by: ["librarian"], effects: [], origin: at("events.shelve") } },
    ]);
    expect([table.table, table.aggregate, table.creates, table.writes, table.deletes, table.sessionAlive]).toStrictEqual([{ schema: "base", name: "loans" }, "loan", [], [], [], false]);
  });

  it("PA-007 the names of the states are data and stay letter for letter", () => {
    const [odd, capital] = [state("on'loan; \\ --"), state(" ON_LOAN ")];
    const { transitions } = loansOf({ machines: [machine([event("take", { from: [odd, capital], to: odd }), event("lose", { to: capital, from: [odd] })], { states: [odd, capital] })] });
    expect(transitions.map(({ from, to }) => [from, to])).toStrictEqual([[["on'loan; \\ --", " ON_LOAN "], "on'loan; \\ --"], [["on'loan; \\ --"], " ON_LOAN "]]);
  });
  it("PA-007 control: an aggregate without a machine has no transition", () => {
    expect([loansOf({}).transitions, loansOf({ machines: [machine([])] }).transitions]).toStrictEqual([[], []]);
  });
});

describe("a condition", () => {
  const GUARD = "(borrower_id != actor.id and actor.desk == front) or due_at < now";

  it("PA-008 the guard of an event has its SQL form and its run-time form, from one expression", () => {
    const rule = loansOf({ machines: [machine([event("return_item", { guard: expr(GUARD, "guard") })])] }).transitions[0]?.rule;
    expect(rule?.guardSource).toBe(GUARD);
    expect(rule?.guard).toStrictEqual({
      kind: "or",
      left: { kind: "and", left: { kind: "compare", path: "borrower_id", op: "!=", rhs: { kind: "path", path: "actor.id" } }, right: { kind: "compare", path: "actor.desk", op: "==", rhs: { kind: "literal", value: "front" } } },
      right: { kind: "compare", path: "due_at", op: "<", rhs: { kind: "path", path: "now" }, as: "datetime" },
    });
    if (rule?.when.c !== "cond") throw new Error("no condition");
    const { ast, bind, kinds, source } = rule.when.cond;
    expect(Object.entries(bind)).toStrictEqual([
      ["borrower_id", { k: "column", row: "target", column: "borrower_id" }], ["actor.id", { k: "actor_id" }], ["actor.desk", { k: "column", row: "actor", column: "desk" }],
      ["due_at", { k: "column", row: "target", column: "due_at" }], ["now", { k: "now" }],
    ]);
    expect(ast).toStrictEqual({
      kind: "or",
      left: { kind: "and", left: { kind: "compare", path: "borrower_id", op: "!=", rhs: { kind: "path", path: "actor.id" }, span: { offset: 1, length: 23 } }, right: { kind: "compare", path: "actor.desk", op: "==", rhs: { kind: "symbol", value: "front" }, span: { offset: 29, length: 19 } } },
      right: { kind: "compare", path: "due_at", op: "<", rhs: { kind: "path", path: "now" }, span: { offset: 53, length: 12 } },
    });
    expect([Object.entries(kinds), source]).toStrictEqual([[["borrower_id", "ref"], ["actor.id", "ref"], ["actor.desk", "enum"], ["due_at", "datetime"], ["now", "datetime"]], GUARD]);
  });

  it("PA-008 the condition of a read rule reaches every role that the rule names", () => {
    const when = expr("status == on_loan", "reads_when");
    const seen = loansOf(reads(read("loan_read_open", { by: everybody, when }))).reads;
    expect(seen.map(({ role: id }) => id)).toStrictEqual(["librarian", "clerk", "member"]);
    for (const { when: sql, guard } of seen) {
      expect(guard).toStrictEqual({ kind: "compare", path: "status", op: "==", rhs: { kind: "literal", value: "on_loan" } });
      if (sql.c !== "cond") throw new Error("no condition");
      expect(sql.cond.ast).toStrictEqual({ kind: "compare", path: "status", op: "==", rhs: { kind: "symbol", value: "on_loan" }, span: { offset: 0, length: 17 } });
      expect([Object.entries(sql.cond.bind), Object.entries(sql.cond.kinds), sql.cond.source]).toStrictEqual([[["status", { k: "column", row: "target", column: "status" }]], [["status", "enum"]], "status == on_loan"]);
    }
  });

  it("PA-008 each rule and each event keeps its own condition, whatever stands beside it", () => {
    const when = (source: string): Partial<ReadRule> => ({ when: expr(source, "reads_when") });
    const { reads: seen, policies } = loansOf(reads(read("a", when("pages > 1")), read("b"), read("c", when("pages > 3")), read("c", { by: [ref(clerk)], ...when("pages > 4") }), read("d", { by: [ref(member), ref(clerk)], ...when("pages > 5") })));
    expect(policies.map(({ using }) => using)).toStrictEqual(seen.map(({ rule, role: id }) => ({ role: id, visibility: rule })));
    expect(seen.map(({ rule, role: id, when: sql, guard }) => [rule, id, sourceOf(sql), limitOf(guard)])).toStrictEqual([
      ["a", "librarian", "pages > 1", 1], ["b", "librarian", null, null], ["c", "librarian", "pages > 3", 3], ["c", "clerk", "pages > 4", 4], ["d", "member", "pages > 5", 5], ["d", "clerk", "pages > 5", 5],
    ]);
    const guarded = (id: string, source: string | null): Event => event(id, { guard: source === null ? null : expr(source, "guard") });
    const { transitions } = loansOf({ entity: entityOf("loan", [status, pages, shelfState]), machines: [machine([guarded("e", "pages > 1"), guarded("f", null), guarded("g", "pages > 3")]), machine([guarded("h", "pages > 4"), guarded("i", "pages > 5")], { name: "shelf", field: shelfState })] });
    expect(transitions.map(({ event: id, rule }) => [id, sourceOf(rule.when), limitOf(rule.guard), rule.guardSource])).toStrictEqual([
      ["e", "pages > 1", 1, "pages > 1"], ["f", null, null, null], ["g", "pages > 3", 3, "pages > 3"], ["h", "pages > 4", 4, "pages > 4"], ["i", "pages > 5", 5, "pages > 5"],
    ]);
  });

  it("PA-008 control: a rule without a condition always holds, and has none at run time", () => {
    const { transitions, reads: seen } = loansOf({ machines: [machine([event("return_item")])], ...reads(read("loan_read")) });
    expect([transitions[0]?.rule.when, transitions[0]?.rule.guard, transitions[0]?.rule.guardSource, seen[0]?.when, seen[0]?.guard]).toStrictEqual([ALWAYS, null, null, ALWAYS, null]);
  });

  it("PA-009 a condition that was checked for another place throws", () => {
    for (const position of ["when", "reads_when", "binding", "precondition", "query_filter", "index_where", "formal"] as const) {
      expect(() => loansOf({ machines: [machine([event("return_item", { guard: expr("pages > 1", position) })])] })).toThrow(`a condition that was checked as \`${position}\` stands as \`guard\``);
    }
    for (const position of ["guard", "when", "binding", "precondition", "query_filter", "index_where", "formal"] as const) {
      expect(() => loansOf(reads(read("loan_read", { when: expr("pages > 1", position) })))).toThrow(`a condition that was checked as \`${position}\` stands as \`reads_when\``);
    }
  });

  it("PA-009 control: each in its own place passes", () => {
    expect(loansOf({ machines: [machine([event("return_item", { guard: expr("pages > 1", "guard") })])], ...reads(read("loan_read", { when: expr("pages > 1", "reads_when") })) }).reads).toHaveLength(1);
  });
});

describe("a read rule", () => {
  it("PA-010 gives each role that it names one entry, and each entry has its policy in the same place", () => {
    const { reads: seen, policies } = loansOf(reads(read("loan_read_all"), read("loan_read_open", { by: [ref(member), ref(clerk)] })));
    const entry = { scope: "all", filters: [], when: ALWAYS, guard: null, hidden: [] };
    expect(seen).toStrictEqual([{ rule: "loan_read_all", role: "librarian", ...entry }, { rule: "loan_read_open", role: "member", ...entry }, { rule: "loan_read_open", role: "clerk", ...entry }]);
    expect(policies.map(({ using, fromRule }) => [using, fromRule])).toStrictEqual(seen.map(({ rule, role: id }) => [{ role: id, visibility: rule }, rule]));
  });

  it("PA-010 `scope: none` gives nothing, also with a condition and beside a rule that reads", () => {
    const nobody = read("loan_none", { scope: "none", by: everybody });
    expect([loansOf(reads(nobody)).reads, loansOf(reads(nobody)).policies]).toStrictEqual([[], []]);
    expect(loansOf(reads(nobody, read("loan_read"))).reads.map(({ rule, role: id }) => [rule, id])).toStrictEqual([["loan_read", "librarian"]]);
    expect(loansOf(reads({ ...nobody, when: expr("pages > 1", "reads_when") })).policies).toStrictEqual([]);
  });

  it("PA-010 control: a table without a read rule, or with one that names nobody, has no policy", () => {
    expect([loansOf({}).policies, loansOf(reads(read("loan_read", { by: [] }))).policies]).toStrictEqual([[], []]);
  });

  it("PA-011 a policy is for whoever is signed in, and opens `select` alone", () => {
    const table = { schema: "base", name: "loans" };
    const same = { table, to: "authenticated", permissive: true, command: "select" };
    expect(loansOf(reads(read("loan_read", { by: [ref(librarian), ref(member)] }))).policies).toStrictEqual([
      { ...same, name: "loans_read_0_librarian", using: { role: "librarian", visibility: "loan_read" }, fromRule: "loan_read" },
      { ...same, name: "loans_read_1_member", using: { role: "member", visibility: "loan_read" }, fromRule: "loan_read" },
    ]);
  });

  it("PA-011 control: the names of the policies of one table differ, also when one role reads by two rules", () => {
    const names = loansOf(reads(read("a"), read("b"), read("c"))).policies.map(({ name }) => name);
    expect(names).toStrictEqual(["loans_read_0_librarian", "loans_read_1_librarian", "loans_read_2_librarian"]);
  });
});

describe("what is not lowered", () => {
  it("PA-012 a filter, a hidden field and another scope throw, although left out they would only show more", () => {
    const filter = expr("borrower_id == actor.id", "query_filter");
    for (const scope of ["all", "none"] as const) {
      expect(() => loansOf(reads(read("loan_read", { scope, filters: [filter] })))).toThrow("the read rule loan_read has filters or hidden fields");
      expect(() => loansOf(reads(read("loan_read_all"), read("loan_read", { scope, filters: [filter] })))).toThrow("the read rule loan_read has filters or hidden fields");
      expect(() => loansOf(reads(read("loan_read", { scope, hidden: [ref(desk)] })))).toThrow("the read rule loan_read has filters or hidden fields");
    }
    for (const scope of ["own", "context"] as const) expect(() => loansOf(reads(read("loan_read", { scope, by: [] })))).toThrow(`the read rule loan_read has the scope "${scope}"`);
    const unknown: ReadRule = { ...read("loan_read"), ...JSON.parse('{"scope":"some"}') };
    expect(() => loansOf(reads(unknown))).toThrow('the read rule loan_read has the scope "some"');
  });

  it("PA-012 a rule for creating, writing or deleting, and a binding of the aggregate throw", () => {
    const rule = { id: "loan_change", by: [ref(librarian)], when: null, fields: null, effects: [], boundaries: [], origin: at("rule") };
    for (const kind of ["creates", "writes", "deletes"] as const) expect(() => loansOf({ access: { ...NO_ACCESS, [kind]: [rule] } })).toThrow("loan has a rule for creating, writing or deleting, or a binding");
    expect(() => loansOf({ bindings: [{ role: ref(librarian), expr: expr("borrower_id == actor.id", "binding") }] })).toThrow("loan has a rule for creating, writing or deleting, or a binding");
  });

  it("PA-012 control: the same rule with none of them passes", () => {
    expect(loansOf({ access: { ...NO_ACCESS, reads: [read("loan_read", { filters: [], hidden: [] })] } }).reads).toHaveLength(1);
  });

  it("PA-013 one id for one role in two read rules throws, and so does a role that a rule names twice", () => {
    const narrow = read("loan_read", { when: expr("status == on_loan", "reads_when") });
    expect(() => loansOf(reads(read("loan_read"), narrow))).toThrow("two read rules of loan have one id for one role");
    expect(() => loansOf(reads(read("loan_read", { by: [ref(clerk), ref(member), ref(clerk)] })))).toThrow("the rule loan_read names one role twice");
    expect(() => loansOf({ machines: [machine([event("return_item", { by: [ref(clerk), ref(clerk)] })])] })).toThrow("the rule return_item names one role twice");
    expect(() => loansOf({ machines: [machine([event("return_item", { to: returned, by: [ref(librarian), ref(role("stranger"))] })])] })).toThrow("the list of the roles does not hold the stranger that is named here");
  });

  it("PA-013 one id for two events of an aggregate throws, in one machine or in two", () => {
    const [narrow, open] = [event("return_item", { guard: expr("borrower_id != actor.id", "guard") }), event("return_item", { by: [ref(member)] })];
    const entity = entityOf("loan", [status, borrower, shelfState]);
    for (const machines of [[machine([narrow, open])], [machine([narrow]), machine([open], { name: "shelf", field: shelfState })]]) expect(() => loansOf({ entity, machines })).toThrow("two events of loan have one id");
  });

  it("PA-013 control: two events with two ids pass", () => {
    expect(loansOf({ machines: [machine([event("return_item"), event("return_late")])] }).transitions).toHaveLength(2);
  });

  it("PA-010 a rule with `scope: none` is checked like the others", () => {
    expect(() => loansOf(reads(read("loan_none", { scope: "none", by: [ref(role("stranger"))] })))).toThrow("the list of the roles does not hold the stranger");
    expect(() => loansOf(reads(read("loan_none", { scope: "none", by: [ref(clerk), ref(clerk)] })))).toThrow("the rule loan_none names one role twice");
    expect(() => loansOf({ entity: entityOf("loan", []), ...reads(read("loan_none", { scope: "none", when: expr("pages > 1", "reads_when") })) })).toThrow("loan does not hold the pages that is named here");
    for (const [first, second] of [["all", "none"], ["none", "all"], ["none", "none"]] as const) expect(() => loansOf(reads(read("loan_read", { scope: first }), read("loan_read", { scope: second })))).toThrow("two read rules of loan have one id for one role");
    expect(() => loansOf(reads(read("loan_none", { scope: "none", when: expr("pages > 1", "guard") })))).toThrow("a condition that was checked as `guard` stands as `reads_when`");
  });

  it("PA-022 a condition on a field that its row does not have throws, also when that row has one of the same name", () => {
    const guarded = (source: string, entity: Aggregate["entity"]): (() => unknown) => () => loansOf({ entity, machines: [machine([event("return_item", { guard: expr(source, "guard") })])] });
    expect(guarded("pages > 1", entityOf("loan", [status, { ...pages }]))).toThrow("loan does not hold the pages that is named here");
    const own = aggregate("staff", "staff_members", { isActor: true, entity: entityOf("staff", [{ ...desk }]) });
    const loan = aggregate("loan", "loans", { machines: [machine([event("return_item", { by: [], guard: expr("actor.desk == front", "guard") })])] });
    expect(() => planned(specOf([], [own, loan]))).toThrow("the row of the actor does not hold the desk that is named here");
    expect(() => planned(specOf([], [loan]))).toThrow("the row of the actor does not hold the desk that is named here");
    const target = { key: "desk", segments: ["desk"], type: { kind: "enum", values: ["front"], nullable: false, resolved: { root: "row", hops: [], field: desk } } } as const;
    const swapped: SpecExpr = { ...expr("pages > 1", "guard"), ast: { kind: "compare", path: target, op: "==", rhs: { kind: "symbol", value: "front" }, span: { offset: 0, length: 13 } } };
    expect(() => loansOf({ machines: [machine([event("return_item", { guard: swapped })])] })).toThrow("loan does not hold the desk that is named here");
    expect(() => loansOf({ entity: entityOf("loan", []), ...reads(read("loan_read", { when: expr("pages > 1", "reads_when") })) })).toThrow("loan does not hold the pages that is named here");
  });

  it("PA-022 a machine on a field of another aggregate, and an event from or to a state of another machine throw", () => {
    expect(() => loansOf({ machines: [machine([event("return_item")], { field: { ...status } })] })).toThrow("loan does not hold the status that is named here");
    for (const wrong of [shelfState, desk]) expect(() => loansOf({ entity: entityOf("loan", [wrong]), machines: [machine([event("return_item")], { field: wrong })] })).toThrow(`the field ${wrong.name} of loan does not hold the state of loan`);
    const shelf = machine([], { name: "shelf", field: shelfState, states: [state("open")] });
    const entity = entityOf("loan", [status, shelfState]);
    for (const change of [{ from: [...shelf.states] }, { to: shelf.states[0] ?? onLoan }]) expect(() => loansOf({ entity, machines: [machine([event("return_item", change)]), shelf] })).toThrow("loan does not hold the open that is named here");
    for (const change of [{ from: [onLoan, state("lost")] }, { to: state("returned") }]) expect(() => loansOf({ machines: [machine([event("return_item", change)])] })).toThrow("loan does not hold the");
  });

  it("PA-022 control: the same conditions and events pass on the fields and states of their own row", () => {
    const { transitions } = loansOf({ machines: [machine([event("return_item", { from: [onLoan, lost], guard: expr("pages > 1 and actor.desk == front", "guard") })])] });
    expect(transitions).toHaveLength(1);
  });

  it("PA-013 control: one id for two roles and one role in two rules pass", () => {
    expect(loansOf(reads(read("loan_read"), read("loan_read", { by: [ref(clerk)] }), read("loan_read_open"))).reads).toHaveLength(3);
  });
});
