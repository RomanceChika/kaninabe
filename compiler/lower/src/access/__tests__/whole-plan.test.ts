import { toCanonicalJson } from "@kaninabe/base/findings";
import * as entry from "@kaninabe/lower/access";
import { empty, planAccess, restrict } from "@kaninabe/lower/access";
import type { AccessGrants, AccessPlan, Lowered } from "@kaninabe/plan";
import { describe, expect, it } from "vitest";
import type { Aggregate, CompleteSpec } from "@kaninabe/spec/model";
import { aggregate, at, clerk, desk, entityOf, event, expr, field, librarian, machine, member, planned, PROFILE, read, reads, ref, role, specOf, staff, status, tableDecl } from "./library.ts";

// C-08a, arch/v3/interfaces.md section 13: the functions, the grants, the problems, and the plan as a whole.

const loan = aggregate("loan", "loans", { machines: [machine([event("return_item", { guard: expr("borrower_id != actor.id", "guard") })])], ...reads(read("loan_read", { by: [ref(member), ref(librarian)] })) });
const book = aggregate("book", "books", reads(read("book_read", { by: [ref(member)] })));
const shelf = aggregate("shelf", "shelves", reads(read("shelf_none", { scope: "none" })));
const EVENTS = tableDecl("domain_events", "domain_events", null);
const library: CompleteSpec = specOf([librarian, clerk, member], [staff, loan, book, shelf], [tableDecl("loans", null, loan), EVENTS]);

const surface = (signedIn: readonly string[]): unknown => [{ role: "anonymous", grants: [] }, { role: "authenticated", grants: signedIn }, { role: "api_connector", grants: [] }];
const rest = ({ tables: _tables, ...others }: AccessGrants): unknown => others;

describe("the functions", () => {
  it("PA-014 each role that a policy asks for has one function, whatever the number of its tables", () => {
    const helper = (id: string): unknown => ({ fn: { key: `base.is_${id}()`, name: { schema: "base", name: `is_${id}` }, args: [], executors: ["authenticated"] }, role: id, returns: "boolean", security: "definer", reads: "actor_own_row" });
    expect(planned(library).plan.helpers).toStrictEqual([helper("librarian"), helper("member")]);
  });

  it("PA-014 control: a role that only an event or a `scope: none` names has no function", () => {
    expect(planned(specOf([librarian], [staff, { ...loan, access: shelf.access }])).plan.helpers).toStrictEqual([]);
  });
});

describe("the grants", () => {
  it("PA-015 a table with a policy is open for `select` to whoever is signed in, and every other one to nobody on the surface", () => {
    expect(planned(library).plan.grants.tables).toStrictEqual([
      { table: { schema: "base", name: "staff_members" }, surface: surface([]), privileged: ["select"] },
      { table: { schema: "base", name: "loans" }, surface: surface(["select"]), privileged: ["select"] },
      { table: { schema: "base", name: "books" }, surface: surface(["select"]), privileged: ["select"] },
      { table: { schema: "base", name: "shelves" }, surface: surface([]), privileged: ["select"] },
      { table: { schema: "base", name: "domain_events" }, surface: surface([]), privileged: [] },
    ]);
  });

  it("PA-015 control: only the table of the framework that the spec declares stands beside the aggregates", () => {
    const names = (spec: CompleteSpec): readonly string[] => planned(spec).plan.grants.tables.map(({ table }) => table.name);
    expect(names(specOf([], [staff], []))).toStrictEqual(["staff_members"]);
    expect(names(specOf([], [staff]))).toStrictEqual(["staff_members"]);
    expect(names(specOf([], [], [EVENTS]))).toStrictEqual(["domain_events"]);
    expect(names(specOf([], [], [tableDecl("audit_log", "domain_events", null)]))).toStrictEqual(["domain_events"]);
  });

  it("PA-012 a table that belongs to nothing or to two throws, for the plan has no line for it", () => {
    expect(() => planned(specOf([], [staff], [tableDecl("notes", null, null)]))).toThrow("the table notes belongs to an aggregate or to the framework, and to one of them");
    expect(() => planned(specOf([], [staff], [tableDecl("staff_members", "domain_events", staff)]))).toThrow("the table staff_members belongs to an aggregate or to the framework, and to one of them");
  });

  it("PA-022 a table of an aggregate that the spec does not hold throws", () => {
    expect(() => planned(specOf([], [staff], [tableDecl("books", null, book)]))).toThrow("the spec does not hold the book that is named here");
    expect(() => planned(specOf([], [staff], [tableDecl("staff_members", null, { ...staff })]))).toThrow("the spec does not hold the staff that is named here");
  });

  it("PA-022 control: a table of an aggregate of the spec passes", () => {
    expect(planned(specOf([], [staff], [tableDecl("staff_members", null, staff)])).plan.grants.tables).toHaveLength(1);
  });

  it("PA-016 what is not about one table is the same for every spec", () => {
    const fixed = {
      sweep: { schemas: ["base", "exposed"] }, sequences: "none_for_surface_roles", schemaCreate: "none_for_surface_roles", temp: "none_for_surface_roles_and_public",
      exposure: { exposedSchemas: ["exposed"], otherApis: "dropped", publicationTables: "none" },
    };
    expect(rest(planned(library).plan.grants)).toStrictEqual(fixed);
    expect(rest(planned(specOf([], [])).plan.grants)).toStrictEqual(fixed);
  });

  it("PA-016 control: the tables are not the same for every spec", () => {
    expect(planned(specOf([], [])).plan.grants.tables).toStrictEqual([]);
  });
});

describe("the problems", () => {
  it("PA-017 a name that the database cannot have is reported once where it stands, and the others too", () => {
    const long = "r".repeat(61);
    const [badDesk, badStatus] = [field("Desk", desk.type), field("sta-tus", { kind: "state", machine: "loan" })];
    const own = aggregate("staff", "staff_members", { isActor: true, entity: entityOf("staff", [badDesk]) });
    const odd = role(long, { claim: { aggregate: ref(own), field: ref(badDesk), values: ["front"] } });
    const spec = specOf([odd], [
      own, aggregate("loan", "Loans", { entity: entityOf("loan", [badStatus]), machines: [machine([event("return_item", { by: [] })], { field: badStatus })] }), aggregate("book", "books", reads(read("book_read", { by: [ref(odd)] }))),
    ]);
    const { plan, problems } = planned(spec);
    expect(problems.map(({ id, at: where, message, class: kind }) => [id, where, message.split(" cannot ")[0], kind])).toStrictEqual([
      ["PK1", at(`roles.${long}`), '"Desk"', "invalid"], ["PK1", at("aggregates.loan"), '"Loans"', "invalid"], ["PK1", at("machine"), '"sta-tus"', "invalid"],
      ["PK1", at("aggregates.book"), `"books_read_0_${long}"`, "invalid"], ["PK1", at(`roles.${long}`), `"is_${long}"`, "invalid"],
    ]);
    expect(plan.tables).toHaveLength(3);
  });

  it.each(['x"; drop table loans; --', "Loans"])("PA-017 a text that is no name is never handed on as one, in a table, a column, a policy, a function or a grant: %s", (text) => {
    const [badDesk, badStatus] = [field(text, desk.type), field(text, { kind: "state", machine: "loan" })];
    const own = aggregate("staff", text, { isActor: true, entity: entityOf("staff", [badDesk]) });
    const odd = role(text, { claim: { aggregate: ref(own), field: ref(badDesk), values: ["front"] } });
    const { plan, problems } = planned(specOf([odd], [own, aggregate("loan", text, { entity: entityOf("loan", [badStatus]), machines: [machine([event("return_item", { by: [] })], { field: badStatus })], ...reads(read("loan_read", { by: [ref(odd)] })) })]));
    const table = { schema: "base", name: "_" };
    expect(problems.length).toBeGreaterThan(0);
    expect(plan.roles[0]?.ground).toStrictEqual({ g: "claim", actorTable: table, field: "_", values: ["front"] });
    expect(plan.tables.map((one) => [one.table, one.transitions.map(({ stateColumn }) => stateColumn), one.policies.map((policy) => [policy.name, policy.table])])).toStrictEqual([[table, [], []], [table, ["_"], [["_", table]]]]);
    expect([plan.helpers.map(({ fn }) => [fn.key, fn.name]), plan.grants.tables.map((grant) => grant.table)]).toStrictEqual([[["base._()", table]], [table, table]]);
  });

  it.each(['x"; drop table loans; --', "Staff"])("PA-017 the table of the people who act is reported once, where it stands, whatever the ground of the role: %s", (text) => {
    const own = aggregate("staff", text, { isActor: true, entity: entityOf("staff", [desk]) });
    const claimed = role("clerk", { claim: { aggregate: ref(own), field: ref(desk), values: ["front"] } });
    const actorTable = { schema: "base", name: "_" };
    for (const [one, ground] of [[member, { g: "actor_row", actorTable, claim: null }], [claimed, { g: "claim", actorTable, field: "desk", values: ["front"] }]] as const) {
      const { plan, problems } = planned(specOf([one], [own]));
      expect(plan.roles[0]?.ground).toStrictEqual(ground);
      expect(problems.map(({ id, at: where }) => [id, where])).toStrictEqual([["PK1", at("aggregates.staff")]]);
    }
  });

  it.each(['x"; drop table loans; --', "Pages"])("PA-017 a bad name in a condition is reported at its rule, and its text goes nowhere: %s", (text) => {
    const badPages = field(text, { kind: "scalar", value: "integer" });
    const path = { pages: { kind: "integer", nullable: false, resolved: { root: "row", hops: [], field: badPages } } } as const;
    const loan = (change: Partial<Aggregate>): Lowered<AccessPlan> => planned(specOf([librarian], [staff, aggregate("loan", "loans", { entity: entityOf("loan", [status, badPages]), ...change })]));
    const guarded = loan({ machines: [machine([event("return_item", { guard: expr("pages > 1", "guard", path) })])] });
    const seen = loan(reads(read("loan_read", { when: expr("pages > 1", "reads_when", path) })));
    for (const [{ plan, problems }, where] of [[guarded, "events.return_item"], [seen, "reads.loan_read"]] as const) {
      const table = plan.tables[1];
      const when = table?.transitions[0]?.rule.when ?? table?.reads[0]?.when;
      expect(when?.c === "cond" ? Object.values(when.cond.bind) : null).toStrictEqual([{ k: "column", row: "target", column: "_" }]);
      expect(problems.map((problem) => [problem.id, problem.at])).toStrictEqual([["PK1", at(where)]]);
    }
  });

  it("PA-017 control: a spec with good names has no problem, up to the longest name", () => {
    expect(planned(library).problems).toStrictEqual([]);
    const id = "r".repeat(63 - "books_read_0_".length);
    const longest = role(id);
    expect(planned(specOf([longest], [staff, aggregate("book", "books", reads(read("book_read", { by: [ref(longest)] })))])).problems).toStrictEqual([]);
  });

  it("PA-018 a platform that can end a session is not supported yet", () => {
    const { problems } = planAccess(library, { ...PROFILE, id: "sessions", sessionAliveExpr: { sql: "auth.session_alive()" } });
    expect(problems).toStrictEqual([{
      id: "PA1", class: "unsupported", at: { file: "product.md" }, subject: { kind: "product", id: "sessions" },
      message: "The platform `sessions` can end a login session, and no policy asks for that yet.", fix: "Use a profile without sessions until the policy is generated.",
    }]);
  });

  it("PA-018 the plan and the other problems come with it", () => {
    const spec = specOf([librarian], [staff, aggregate("loan", "Loans", reads(read("loan_read")))]);
    const found = planAccess(spec, { ...PROFILE, sessionAliveExpr: { sql: "auth.session_alive()" } });
    const plain = planAccess(spec, PROFILE);
    expect(found.problems.map(({ id }) => id)).toStrictEqual(["PA1", ...plain.problems.map(({ id }) => id)]);
    expect([plain.problems.length > 0, found.plan]).toStrictEqual([true, plain.plan]);
  });

  it("PA-018 control: a platform that knows no sessions has no problem", () => {
    expect(planAccess(library, PROFILE).problems).toStrictEqual([]);
  });
});

const frozen = (value: unknown, seen = new Set<unknown>()): void => {
  if (typeof value !== "object" || value === null || seen.has(value)) return;
  seen.add(value);
  Object.freeze(value);
  for (const inner of Object.values(value)) frozen(inner, seen);
};
const objectsIn = (value: unknown, found = new Set<unknown>()): Set<unknown> => {
  if (typeof value !== "object" || value === null || found.has(value)) return found;
  found.add(value);
  for (const inner of Object.values(value)) objectsIn(inner, found);
  return found;
};

describe("the plan as a whole", () => {
  it("PA-019 the spec stays as it was, the plan holds no node of it, and the same spec gives the same plan again", () => {
    frozen(library);
    const [first, second] = [planned(library), planned(library)];
    expect(toCanonicalJson(first)).toBe(toCanonicalJson(second));
    const nodes = [...library.roles, ...library.aggregates, ...library.aggregates.flatMap(({ access, entity, machines }) => [access, entity, ...entity.fields, ...access.reads, ...machines, ...machines.flatMap(({ events, states }) => [...events, ...states])])];
    const held = objectsIn(first);
    expect(nodes.filter((node) => held.has(node))).toStrictEqual([]);
  });

  it("PA-019 control: another rule gives another plan", () => {
    const other = specOf([librarian, clerk, member], [staff, loan, { ...book, access: shelf.access }, shelf]);
    expect(toCanonicalJson(planned(other))).not.toBe(toCanonicalJson(planned(library)));
  });

  it("PA-020 no scope takes a part of the access away, and nothing at all is the plan of an empty spec", () => {
    const { plan } = planned(library);
    for (const scope of [{ all: true }, { all: false, subjects: [] }, { all: false, subjects: [{ kind: "aggregate", id: "book" }] }] as const) expect(restrict(plan, scope)).toBe(plan);
    expect(toCanonicalJson(empty())).toBe(toCanonicalJson(planned(specOf([], [])).plan));
  });

  it("PA-020 control: the plan of a spec with a role is not the empty one", () => {
    expect(toCanonicalJson(planned(specOf([librarian], [staff])).plan)).not.toBe(toCanonicalJson(empty()));
  });

  it("PA-021 exports what the design book has landed", () => {
    expect(Object.keys(entry).toSorted((a, b) => (a < b ? -1 : 1))).toStrictEqual(["empty", "operandOf", "planAccess", "restrict"]);
  });

  it("PA-021 control: `splitActorTerms` is not there yet", () => {
    expect("splitActorTerms" in entry).toBe(false);
  });
});
