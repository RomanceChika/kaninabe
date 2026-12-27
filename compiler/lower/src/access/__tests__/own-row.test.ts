import type { PathType } from "@kaninabe/expr";
import type { CondOrConst, TableAccess } from "@kaninabe/plan";
import type { Aggregate, Field, Hop, ResolvedPath } from "@kaninabe/spec/model";
import { describe, expect, it } from "vitest";
import { aggregate, at, desk, entityOf, event, expr, field, librarian, loansOf, machine, member, NO_ACCESS, planned, read, reads, ref, specOf, staff, status } from "./library.ts";

// C-08a, arch/v3/interfaces.md section 13: the table of the people who act is a table like any other, and each table has its own rules.

const id = field("id", { kind: "scalar", value: "ref" });
const onRow = (of: Field): ResolvedPath => ({ root: "row", hops: [], field: of });
const DESK = { kind: "enum", values: ["front", "back", "archive"], nullable: false } as const;
const PATHS: Readonly<Record<string, PathType<ResolvedPath>>> = {
  id: { kind: "ref", nullable: false, resolved: onRow(id) }, desk: { ...DESK, resolved: onRow(desk) }, "actor.status": { kind: "enum", values: ["on_loan"], nullable: false, resolved: { root: "actor", field: status } },
};
const people = (change: Partial<Aggregate>): Aggregate => aggregate("staff", "staff_members", { isActor: true, entity: { ...entityOf("staff", []), fields: [id, desk] }, ...change });
const staffOf = (change: Partial<Aggregate>): TableAccess | undefined => planned(specOf([member], [people(change)])).plan.tables[0];
const bindOf = (when: CondOrConst | undefined): unknown => (when?.c === "cond" ? Object.entries(when.cond.bind) : null);
const onlyOwn = read("staff_read", { by: [ref(member)], when: expr("id == actor.id", "reads_when", PATHS) });

describe("the table of the people who act", () => {
  it("PA-001 a field of the row that is read and the same field of who reads it are two operands", () => {
    expect(bindOf(staffOf(reads(onlyOwn))?.reads[0]?.when)).toStrictEqual([["id", { k: "column", row: "target", column: "id" }], ["actor.id", { k: "actor_id" }]]);
    expect(staffOf(reads(onlyOwn))?.sessionAlive).toBe(false);
    const move = event("move", { by: [], guard: expr("desk == actor.desk", "guard", PATHS) });
    const [table] = planned(specOf([], [people({ entity: { ...entityOf("staff", []), fields: [id, desk, status] }, machines: [machine([move])] })])).plan.tables;
    expect(bindOf(table?.transitions[0]?.rule.when)).toStrictEqual([["desk", { k: "column", row: "target", column: "desk" }], ["actor.desk", { k: "column", row: "actor", column: "desk" }]]);
  });

  it("PA-012 what is not lowered throws there too", () => {
    const rule = { id: "staff_change", by: [ref(member)], when: null, fields: null, effects: [], boundaries: [], origin: at("rule") };
    for (const kind of ["creates", "writes", "deletes"] as const) expect(() => staffOf({ access: { ...NO_ACCESS, [kind]: [rule] } })).toThrow("staff has a rule for creating, writing or deleting, or a binding");
    expect(() => staffOf(reads({ ...onlyOwn, filters: [expr("id == actor.id", "query_filter", PATHS)] }))).toThrow("the read rule staff_read has filters or hidden fields");
  });

  it("PA-013 two read rules with one id throw there too", () => {
    expect(() => staffOf(reads(onlyOwn, { ...onlyOwn, when: null }))).toThrow("two read rules of staff have one id for one role");
  });
});

describe("two tables", () => {
  it("PA-008 a rule and an event of one table keep their conditions beside those of the same id on another", () => {
    const place = field("place", { kind: "state", machine: "loan" });
    const book = aggregate("book", "books", { entity: entityOf("book", [place]), machines: [machine([event("move")], { field: place })], ...reads(read("read")) });
    const loan = aggregate("loan", "loans", { machines: [machine([event("move", { guard: expr("pages > 1", "guard") })])], ...reads(read("read", { when: expr("pages > 2", "reads_when") })) });
    for (const pair of [[book, loan], [loan, book]]) {
      const { tables } = planned(specOf([librarian], [staff, ...pair])).plan;
      const kinds = tables.slice(1).map((table) => [table.aggregate, table.reads[0]?.when.c, table.reads[0]?.guard === null, table.transitions[0]?.rule.when.c, table.transitions[0]?.rule.guard === null]);
      expect(Object.fromEntries(kinds.map(([name, ...rest]) => [name, rest]))).toStrictEqual({ book: ["always", true, "always", true], loan: ["cond", false, "cond", false] });
    }
  });

  it("PA-002 a rule whose condition goes over a reference throws, also when the aggregate has the field itself", () => {
    const over = (hops: readonly Hop[]): typeof PATHS => ({ "renewed_from.status": { kind: "enum", values: ["on_loan", "returned"], nullable: false, resolved: { root: "row", hops, field: status } } });
    const renewed = over([{ from: "loan", via: "renewed_from", to: "loan" }]);
    const source = "renewed_from.status == returned";
    expect(() => loansOf({ machines: [machine([event("renew", { guard: expr(source, "guard", renewed) })])] })).toThrow("the path to status goes over a reference");
    expect(() => loansOf(reads(read("loan_read", { when: expr(source, "reads_when", renewed) })))).toThrow("the path to status goes over a reference");
    expect(bindOf(loansOf(reads(read("loan_read", { when: expr(source, "reads_when", over([])) }))).reads[0]?.when)).toStrictEqual([["renewed_from.status", { k: "column", row: "target", column: "status" }]]);
  });

  it("PA-022 a condition on a field of the row, named as one of who acts, throws, with or without the people who act", () => {
    const loan = { machines: [machine([event("return_item", { by: [], guard: expr("actor.status == on_loan", "guard", PATHS) })])] };
    expect(() => loansOf(loan)).toThrow("the row of the actor does not hold the status that is named here");
    expect(() => planned(specOf([], [aggregate("loan", "loans", loan)]))).toThrow("the row of the actor does not hold the status that is named here");
  });

  it("PA-022 control: the same condition passes on people who have the field", () => {
    const loan = aggregate("loan", "loans", { machines: [machine([event("return_item", { by: [], guard: expr("actor.status == on_loan", "guard", PATHS) })])] });
    expect(planned(specOf([], [people({ entity: { ...entityOf("staff", []), fields: [id, desk, status] } }), loan])).problems).toStrictEqual([]);
  });
});
