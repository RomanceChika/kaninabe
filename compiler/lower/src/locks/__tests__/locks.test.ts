import { planLocks } from "@kaninabe/lower/locks";
import { checkId, toCanonicalJson } from "@kaninabe/base/findings";
import { functionKey, idOf, numberedRow, paramName } from "@kaninabe/plan";
import type { AccessPlan, CondOrConst, ForeignKeyPlan, LockReason, Operand, QName, RolePlan, SchemaPlan, TableAccess, TablePlan, TriggerPlan, WriteShape } from "@kaninabe/plan";
import { describe, expect, it } from "vitest";
import { accessOf, BOOKS, claimOf, condOn, field, filledOf, fillingsOf, GIVE_BACK, LIBRARIAN, LIBRARY, LOANS, lookingOnlyWhereItMay, MEMBER, MEMBERS, moveOf, named, readOf, roleOf, ROLES, ruleOf, rulesOf, schemaOf, tableOf, TARGET, triggerOf, when } from "./library.ts";

const LOAN_ID = paramName(field("p_loan_id"));

interface Change { readonly schema?: SchemaPlan; readonly access?: AccessPlan; readonly write?: Partial<WriteShape> }
/** The plans as they come from elsewhere: two equal names in them are never one object. */
const apart = (input: Parameters<typeof planLocks>[0]): Parameters<typeof planLocks>[0] => JSON.parse(JSON.stringify(input));
const inputOf = ({ schema = LIBRARY, access = ROLES, write = {} }: Change): Parameters<typeof planLocks>[0] => ({ schema, access, write: { ...GIVE_BACK, ...write } });
const planned = (change: Change = {}): ReturnType<typeof planLocks> => lookingOnlyWhereItMay(planLocks, apart(inputOf(change)));
/** What is said about the input, or `planned` when the whole answer is the one of its tables, its target and its place: two locks, or one lock and `PL2`. */
const answerOf = (input: Parameters<typeof planLocks>[0], given: Parameters<typeof planLocks>[0], run: typeof planLocks): string => {
  try {
    const { actorTable, table, target, at } = input.write;
    const answer = toCanonicalJson(run(given));
    if (actorTable === null || target === null) return answer;
    const whole = toCanonicalJson(actorTable) === toCanonicalJson(table) ? sharedLockOf(table, target, at) : locksOf(actorTable, table, target);
    return answer === toCanonicalJson(whole) ? "planned" : answer;
  } catch (error) {
    return error instanceof Error ? error.message : "no error";
  }
};
/** The same, and that the plans that were given stay as they were, whether locks come back, a finding, or an error. */
const saidOf = (input: Parameters<typeof planLocks>[0], run: typeof planLocks): string => {
  const given = apart(input);
  const said = answerOf(input, given, run);
  return JSON.stringify(given) === JSON.stringify(input) ? said : `the plans were changed, and: ${said}`;
};
/** Other functions and other places in the specs: they are only written into what is said. */
const FUNCTIONS = [functionKey(named("a"), []), functionKey(named("edit_member", "exposed"), ["uuid", "text", "jsonb"]), functionKey(named("loans"), ["uuid"])];
/** What is said about the change. It is one answer when no other place is looked at, and whatever stands in the places that decide nothing about the locks. */
const answerTo = (change: Change): string => {
  const input = inputOf(change);
  const watched = saidOf(input, (given) => lookingOnlyWhereItMay(planLocks, given));
  const elsewhere = FUNCTIONS.map((fn) => saidOf({ ...input, write: { ...input.write, fn, at: { file: "docs/specs/other.md", pointer: fn } } }, planLocks).replace(`No locks are planned for ${fn}:`, `No locks are planned for ${input.write.fn}:`));
  return [...new Set([watched, ...elsewhere, ...fillingsOf(input).map((plans) => saidOf({ ...input, ...plans }, planLocks))])].join(" or ");
};
/** What is said when no other place is looked at, and when all the places that decide nothing are filled: the two that see the most, for the tests with thousands of inputs. */
const saidTwice = (change: Change): readonly string[] => {
  const input = inputOf(change);
  return [saidOf(input, (given) => lookingOnlyWhereItMay(planLocks, given)), saidOf({ ...input, ...filledOf(input) }, planLocks)];
};
const HEAD = "No locks are planned for exposed.apply_loan_transition(uuid): ";
const refusedFor = (what: string): string => `${HEAD}this version does not lock for ${what}.`;

const ACTOR_ROW = { by: "id", value: { k: "actor_id" } } as const;
const locksOf = (actorTable: QName, table: QName, target: Operand): ReturnType<typeof planLocks> => ({
  plan: { statements: [{ table: actorTable, mode: "share", rows: [ACTOR_ROW], orderById: false, why: ["actor"] }, { table, mode: "update", rows: [{ by: "id", value: target }], orderById: false, why: ["target"] }] },
  problems: [],
});
/** The answer for a change of a row of the actor's own table. */
const sharedLockOf = (table: QName, target: Operand, at: WriteShape["at"]): ReturnType<typeof planLocks> => ({
  plan: { statements: [{ table, mode: "update", rows: [ACTOR_ROW, { by: "id", value: target }], orderById: true, why: ["actor", "target"] }] },
  problems: [{
    id: checkId("PL2"), class: "unsupported", at, subject: { kind: "table", id: table.name }, message: `An operation on \`${table.name}\` also reads the actor's own row from it, to judge the role.`,
    fix: `This version does not support it: move the state that the operation changes to another entity than the actor \`${table.name}\`, or ground the roles in a field of another entity.`,
  }],
});

describe("the locks of a change of one row", () => {
  it("PL-001 the actor's own row comes first and is shared, and the row that changes comes second and is held for the update", () => {
    expect(planned()).toStrictEqual(locksOf(MEMBERS, LOANS, TARGET));
  });
  it("PL-001 control: the names of the tables do not decide the order, and what is written decides the second lock", () => {
    const [first, last] = [named("a", "exposed"), named("z")];
    const schema = schemaOf(tableOf(first), tableOf(last));
    for (const [actorTable, table] of [[first, last], [last, first]] as const) {
      const access = { ...accessOf(roleOf("member", claimOf(actorTable))), tables: [rulesOf(table)] };
      expect(planned({ schema, access, write: { table, actorTable } })).toStrictEqual(locksOf(actorTable, table, TARGET));
    }
    expect(planned({ write: { table: BOOKS } })).toStrictEqual(locksOf(MEMBERS, BOOKS, TARGET));
  });
  /** A look at a place that decides nothing, in every way that a program can look: by its name, and without saying one. */
  const looks: readonly (readonly [string, string, (input: ReturnType<typeof inputOf>) => unknown])[] = [
    ["its name", "access.helpers", ({ access }) => access.helpers],
    ["its name in an entry of a list", "access.tables[].aggregate", ({ access }) => access.tables.filter(({ aggregate }) => aggregate === null)],
    ["its name inside a place that may be looked at", "access.tables[].reads[].when.cond.kinds", ({ access }) => access.tables.flatMap(({ reads }) => reads.map((read) => (read.when.c === "cond" ? read.when.cond.kinds : null)))],
    ["in", "schema.tables[].exclusions", ({ schema }) => schema.tables.some((table) => "exclusions" in table)],
    ["Object.hasOwn", "schema.views", ({ schema }) => Object.hasOwn(schema, "views")],
    ["Object.getOwnPropertyDescriptor", "access.grants", ({ access }) => Object.getOwnPropertyDescriptor(access, "grants")],
    ["Object.getOwnPropertyDescriptor of a list", "schema.tables[].toJSON", ({ schema }) => JSON.stringify(Object.getOwnPropertyDescriptor(schema.tables, 0)?.value)],
    ["Object.keys", "the names in access", ({ access }) => Object.keys(access)],
    ["Object.values", "the names in write", ({ write }) => Object.values(write)],
    ["Object.entries", "the names in schema", ({ schema }) => Object.entries(schema)],
    ["Reflect.ownKeys", "the names in access.roles[]", ({ access }) => access.roles.map((role) => Reflect.ownKeys(role))],
    ["a spread", "the names in write", ({ write }) => ({ ...write })],
    ["the rest of a pattern", "the names in schema", ({ schema: { tables, ...rest } }) => [tables, rest]],
    ["Object.assign", "the names in access", ({ access }) => Object.assign({}, access)],
    ["for in", "the names in schema.tables[]", ({ schema }) => { for (const table of schema.tables) for (const name in table) return name; return null; }],
    ["JSON.stringify", "schema.toJSON", ({ schema }) => JSON.stringify(schema)],
    ["JSON.stringify of a list", "schema.tables[].toJSON", ({ schema }) => JSON.stringify(schema.tables)],
    ["a text", "write.Symbol(Symbol.toPrimitive)", ({ write }) => String(write)],
  ];
  it.each(looks)("PL-002 control: a look through %s at a place that must not decide the locks is an error", (_way, place, look) => {
    const reads = [readOf({ when: when({ k: "now" }) })];
    const given = apart(inputOf({ access: { ...ROLES, tables: [rulesOf(LOANS, { reads })] } }));
    expect(() => lookingOnlyWhereItMay(look, given)).toThrow(new Error(`The locks do not depend on ${place}.`));
    const catching = (input: typeof given): unknown => { try { return look(input); } catch { return "caught"; } };
    expect(() => lookingOnlyWhereItMay(catching, given)).toThrow(new Error(`The locks do not depend on ${place}.`));
    expect(() => lookingOnlyWhereItMay((input) => { catching(input); throw new Error("another"); }, given)).toThrow(new Error(`The locks do not depend on ${place}.`));
    expect(() => lookingOnlyWhereItMay(({ access }) => structuredClone(access), given)).toThrow("could not be cloned");
    expect(lookingOnlyWhereItMay(({ access }) => access, given)).toStrictEqual(given.access);
  });
  it("PL-002 the plans that were given stay as they were, and the same input gives the same locks", () => {
    const own = (name: string): CondOrConst => when({ k: "column", row: "target", column: field(name) });
    const twice = [ruleOf(own("due_at")), ruleOf(own("book_id"))];
    const rules = rulesOf(LOANS, { creates: twice, writes: twice, deletes: twice, transitions: [moveOf(own("due_at")), moveOf(own("book_id"))], reads: [readOf({ filters: [condOn({ k: "now" }), condOn({ k: "actor_id" })] }), readOf({ when: own("due_at") })] });
    const access = { ...accessOf(LIBRARIAN, MEMBER, roleOf("a_role", claimOf(MEMBERS), [claimOf(MEMBERS), claimOf(MEMBERS, ["chief"])])), tables: [rules, rulesOf(MEMBERS), rulesOf(BOOKS)] };
    const schema = { ...schemaOf(tableOf(LOANS), tableOf(MEMBERS), tableOf(BOOKS)), frameworkTables: [tableOf(named("jobs"), { origin: "framework" }), tableOf(named("domain_events"), { origin: "framework" })] };
    const given = { schema, access, write: { ...GIVE_BACK } };
    const before = structuredClone(given);
    const answer = planLocks(given);
    expect(given).toStrictEqual(before);
    expect(planLocks(given)).toStrictEqual(answer);
  });
  it("PL-002 control: another target gives another lock", () => {
    const other: Operand = { k: "param", name: LOAN_ID };
    expect(planned({ write: { target: other } })).toStrictEqual(locksOf(MEMBERS, LOANS, other));
  });
});

describe("a change of the actor's own table", () => {
  it("PL-003 it is a finding, and the plan holds both rows in one lock for the update", () => {
    expect(planned({ write: { table: MEMBERS } })).toStrictEqual(sharedLockOf(MEMBERS, TARGET, GIVE_BACK.at));
  });
  it("PL-003 the finding stands at the place of the write, and the lock takes the target that the write names", () => {
    const [at, target] = [{ file: "docs/specs/domain/member/member.state_spec.md", pointer: "events[1]" }, { k: "param", name: LOAN_ID }] as const;
    expect(planned({ write: { table: MEMBERS, at, target } })).toStrictEqual(sharedLockOf(MEMBERS, target, at));
  });
  it("PL-003 the finding and the lock are of the table that is written, whatever its name and schema", () => {
    for (const table of [BOOKS, named("staff", "exposed")]) {
      const access = { ...accessOf(roleOf("keeper", claimOf(table))), tables: [rulesOf(table)] };
      expect(planned({ schema: schemaOf(tableOf(table)), access, write: { table, actorTable: table } })).toStrictEqual(sharedLockOf(table, TARGET, GIVE_BACK.at));
    }
  });
  it("PL-003 control: a table with the same name in another schema is another table", () => {
    const other = named("members", "exposed");
    expect(planned({ schema: schemaOf(tableOf(MEMBERS), tableOf(other)), access: { ...ROLES, tables: [rulesOf(other)] }, write: { table: other } })).toStrictEqual(locksOf(MEMBERS, other, TARGET));
  });
});

const via = field("book_id");
describe("what this version does not lock for", () => {
  it.each<readonly [string, Partial<WriteShape>]>([
    ["a write of the kind insert", { kind: "insert" }],
    ["a write of the kind delete", { kind: "delete" }],
    ["a target that no parameter names", { target: { k: "actor_id" } }],
    ["a target that no parameter names", { target: { k: "column", row: "actor", column: via } }],
    ["a target that no parameter names", { target: { k: "literal", type: "uuid", value: null } }],
    ["the state of a parent", { occParents: [{ table: BOOKS, via }] }],
    ["a guard that reads a parent", { guardReads: [{ steps: [{ table: BOOKS, via }] }] }],
    ["a reference that is written", { writtenRefs: [{ column: via, references: BOOKS, value: TARGET }] }],
    ["the key of a creation", { createKey: TARGET }],
    ["a row that is captured", { captures: true }],
    ["the state of a parent, nor for a row that is captured", { occParents: [{ table: BOOKS, via }], captures: true }],
  ])("PL-004 it throws and names %s", (what, write) => {
    expect(answerTo({ write })).toBe(refusedFor(what));
  });
  it.each<readonly [string, Operand]>([
    ["reach", { k: "reach", from: "actor", steps: [{ table: BOOKS, via }], column: via }],
    ["change", { k: "change", param: LOAN_ID, key: via, type: "uuid", onAbsent: TARGET }],
    ["now", { k: "now" }],
    ["literal with a value", { k: "literal", type: "text", value: "a-value-of-somebody" }],
  ])("PL-004 it throws for a target of the kind %s, and says no value of it", (_kind, target) => {
    expect(answerTo({ write: { target } })).toBe(refusedFor("a target that no parameter names"));
  });
  it("PL-004 it throws for a write without a target or without a table of the actor, and names every other shape too", () => {
    expect(answerTo({ write: { target: null } })).toBe(refusedFor("a target that no parameter names"));
    expect(answerTo({ write: { actorTable: null } })).toBe(refusedFor("an actor without a table"));
    const creation: Partial<WriteShape> = { kind: "insert", target: null, actorTable: null, createKey: TARGET, captures: true };
    expect(answerTo({ write: creation })).toBe(refusedFor("a write of the kind insert, nor for a target that no parameter names, nor for the key of a creation, nor for a row that is captured, nor for an actor without a table"));
  });
  it("PL-004 control: the change of one row that a parameter names gets its locks", () => {
    expect(answerTo({})).toBe("planned");
  });

  it.each(["insert", "update", "delete"] as const)("PL-005 it throws for a table with a trigger on %s", (event) => {
    expect(answerTo({ schema: schemaOf(tableOf(LOANS, { triggers: [triggerOf(LOANS, event)] }), tableOf(MEMBERS)) })).toBe(refusedFor("a table with a trigger: loans"));
  });
  it.each(["framework", "hand_written"] as const)("PL-005 it throws for a table of the origin %s", (origin) => {
    expect(answerTo({ schema: schemaOf(tableOf(LOANS, { origin }), tableOf(MEMBERS)) })).toBe(refusedFor("a table that is written by hand or by the framework: loans"));
  });
  it("PL-005 it throws for a table that the schema plan does not have, also when only the framework or another schema has the name", () => {
    const missing = refusedFor("a table that the spec does not make: loans");
    expect(answerTo({ schema: schemaOf(tableOf(MEMBERS)) })).toBe(missing);
    expect(answerTo({ schema: { ...schemaOf(tableOf(MEMBERS)), frameworkTables: [tableOf(LOANS)] } })).toBe(missing);
    expect(answerTo({ schema: { ...schemaOf(tableOf(MEMBERS)), frameworkTables: [tableOf(LOANS, { origin: "framework" })] } })).toBe(refusedFor("a table that the spec does not make: loans, nor for a table that is written by hand or by the framework: loans"));
    expect(answerTo({ schema: schemaOf(tableOf(MEMBERS), tableOf(named("loans", "exposed"))) })).toBe(missing);
  });
  it("PL-005 it throws for a view, and for a table that only grows", () => {
    const view = { name: named("loans", "exposed"), over: LOANS, columns: [], securityInvoker: true, maskPredicates: [] } as const;
    expect(answerTo({ schema: { ...LIBRARY, views: [view] }, access: { ...ROLES, tables: [rulesOf(view.name)] }, write: { table: view.name } })).toBe(refusedFor("a table that the spec does not make: loans"));
    expect(answerTo({ schema: schemaOf(tableOf(LOANS, { appendOnly: true }), tableOf(MEMBERS)) })).toBe(refusedFor("a table that only grows: loans"));
  });
  it("PL-005 it looks at every table of the name, first or last, so none hides another", () => {
    expect(answerTo({ schema: schemaOf(tableOf(LOANS, { triggers: [triggerOf(LOANS, "update")] }), tableOf(LOANS), tableOf(MEMBERS)) })).toBe(refusedFor("a table with a trigger: loans"));
    expect(answerTo({ schema: schemaOf(tableOf(LOANS, { origin: "hand_written" }), tableOf(LOANS), tableOf(MEMBERS)) })).toBe(refusedFor("a table that is written by hand or by the framework: loans"));
    expect(answerTo({ schema: schemaOf(tableOf(LOANS), tableOf(LOANS, { triggers: [triggerOf(LOANS, "update")] }), tableOf(MEMBERS)) })).toBe(refusedFor("a table with a trigger: loans"));
    expect(answerTo({ schema: schemaOf(tableOf(LOANS), tableOf(LOANS, { origin: "hand_written" }), tableOf(MEMBERS)) })).toBe(refusedFor("a table that is written by hand or by the framework: loans"));
  });
  it("PL-005 it looks at the tables of the framework too, when one has the name", () => {
    expect(answerTo({ schema: { ...LIBRARY, frameworkTables: [tableOf(LOANS, { triggers: [triggerOf(LOANS, "update")] })] } })).toBe(refusedFor("a table with a trigger: loans"));
    for (const origin of ["framework", "hand_written"] as const) expect(answerTo({ schema: { ...LIBRARY, frameworkTables: [tableOf(LOANS, { origin })] } })).toBe(refusedFor("a table that is written by hand or by the framework: loans"));
  });
  it("PL-005 control: a trigger of another table, a second table of the name, and a table of the framework beside it change nothing", () => {
    expect(answerTo({ schema: schemaOf(tableOf(LOANS), tableOf(MEMBERS), tableOf(BOOKS, { triggers: [triggerOf(BOOKS, "update")] })) })).toBe("planned");
    expect(answerTo({ schema: schemaOf(tableOf(LOANS), tableOf(LOANS), tableOf(MEMBERS)) })).toBe("planned");
    expect(answerTo({ schema: schemaOf(tableOf(LOANS), tableOf(MEMBERS, { triggers: [triggerOf(MEMBERS, "update")] })) })).toBe("planned");
    expect(answerTo({ schema: { ...LIBRARY, frameworkTables: [tableOf(named("domain_events"), { origin: "framework", triggers: [triggerOf(named("domain_events"), "update")] })] } })).toBe("planned");
  });

  it("PL-006 it throws when the row that is locked for the actor is not the one that a role is judged on", () => {
    const elsewhere = "a role that is judged on a row of another table";
    expect(answerTo({ schema: schemaOf(tableOf(LOANS)) })).toBe(refusedFor("an actor in a table that the spec does not make: members"));
    expect(answerTo({ access: accessOf() })).toBe(refusedFor("an actor in a table that no role is judged on: members"));
    for (const ground of [{ g: "session", kind: "anonymous" }, { g: "session", kind: "system" }, { g: "binding", table: LOANS, column: via, hops: [] }] as const) {
      expect(answerTo({ access: accessOf(LIBRARIAN, roleOf("other", ground)) })).toBe(refusedFor("a role that is not judged on the actor's own row"));
    }
    expect(answerTo({ write: { actorTable: BOOKS } })).toBe(refusedFor(`an actor in a table that no role is judged on: books, nor for ${elsewhere}`));
    for (const claim of [claimOf(BOOKS), claimOf(BOOKS, ["chief", "keeper"])]) {
      for (const role of [roleOf("keeper", claim), roleOf("keeper", claimOf(MEMBERS), [claim]), roleOf("keeper", { g: "actor_row", actorTable: MEMBERS, claim })]) expect(answerTo({ access: accessOf(LIBRARIAN, role) })).toBe(refusedFor(elsewhere));
    }
    expect(answerTo({ access: accessOf(LIBRARIAN, roleOf("keeper", { g: "actor_row", actorTable: BOOKS, claim: null })) })).toBe(refusedFor(elsewhere));
    expect(answerTo({ access: accessOf(LIBRARIAN, roleOf("keeper", claimOf(MEMBERS), [claimOf(BOOKS)])) })).toBe(refusedFor(elsewhere));
    expect(answerTo({ access: accessOf(LIBRARIAN, roleOf("keeper", claimOf(named("members", "exposed")))) })).toBe(refusedFor(elsewhere));
  });
  it("PL-006 control: every ground and gate on the same table gets its locks, each one alone too", () => {
    const whole = roleOf("keeper", { g: "actor_row", actorTable: MEMBERS, claim: claimOf(MEMBERS) }, [claimOf(MEMBERS)]);
    for (const table of [LOANS, MEMBERS]) for (const roles of [[LIBRARIAN], [MEMBER], [whole], [LIBRARIAN, MEMBER, whole]]) expect(answerTo({ access: accessOf(...roles), write: { table } })).toBe("planned");
  });

  it("PL-006 it throws when the table of the actor is not one that the spec makes", () => {
    const missing = refusedFor("an actor in a table that the spec does not make: members");
    expect(answerTo({ schema: { ...schemaOf(tableOf(LOANS)), frameworkTables: [tableOf(MEMBERS)] } })).toBe(missing);
    expect(answerTo({ schema: schemaOf(tableOf(LOANS), tableOf(named("members", "exposed"))) })).toBe(missing);
    for (const origin of ["framework", "hand_written"] as const) expect(answerTo({ schema: schemaOf(tableOf(LOANS), tableOf(MEMBERS, { origin })) })).toBe(missing);
    for (const origin of ["framework", "hand_written"] as const) expect(answerTo({ schema: { ...LIBRARY, frameworkTables: [tableOf(MEMBERS, { origin })] } })).toBe(missing);
    for (const [first, last] of [["spec", "hand_written"], ["hand_written", "spec"]] as const) expect(answerTo({ schema: schemaOf(tableOf(LOANS), tableOf(MEMBERS, { origin: first }), tableOf(MEMBERS, { origin: last })) })).toBe(missing);
  });
  it("PL-006 it looks at every role and every gate, wherever it stands", () => {
    const elsewhere = refusedFor("a role that is judged on a row of another table");
    const [good, bad] = [claimOf(MEMBERS), claimOf(BOOKS)];
    expect(answerTo({ access: accessOf(roleOf("keeper", bad), LIBRARIAN) })).toBe(elsewhere);
    expect(answerTo({ access: accessOf(roleOf("keeper", good, [good, bad])) })).toBe(elsewhere);
    expect(answerTo({ access: accessOf(roleOf("keeper", good, [bad, good])) })).toBe(elsewhere);
    const notOwn = refusedFor("a role that is not judged on the actor's own row");
    expect(answerTo({ access: accessOf(roleOf("other", { g: "session", kind: "system" }), LIBRARIAN) })).toBe(notOwn);
    expect(answerTo({ access: accessOf(LIBRARIAN, roleOf("other", { g: "binding", table: MEMBERS, column: via, hops: [] })) })).toBe(notOwn);
  });

  const EXPOSED_MEMBERS = named("members", "exposed");
  const tables = [MEMBERS, BOOKS, EXPOSED_MEMBERS];
  const claims = tables.map((table) => claimOf(table));
  /** Every ground of a role with the tables whose row it is judged on, and every set of up to two gates with theirs. */
  const grounds: readonly (readonly [RolePlan["ground"], readonly QName[]])[] = [
    [{ g: "session", kind: "system" }, []],
    [{ g: "binding", table: MEMBERS, column: field("book_id"), hops: [] }, []],
    ...claims.map((claim) => [claim, [claim.actorTable]] as const),
    ...tables.flatMap((actorTable) => [null, ...claims].map((claim) => [{ g: "actor_row", actorTable, claim }, [actorTable, ...(claim === null ? [] : [claim.actorTable])]] as const)),
  ];
  const gateSets = [[], ...claims.map((claim) => [claim]), ...claims.flatMap((first) => claims.map((second) => [first, second]))];
  it.each(grounds)("PL-003 PL-004 PL-006 every table that a role is judged on counts, whatever the ground and the gates beside it: %j", (ground, ofGround) => {
    for (const gates of gateSets) {
      const judged = [...ofGround, ...gates.map((gate) => gate.actorTable)];
      const names = [
        ...(ofGround.length === 0 ? ["a role that is not judged on the actor's own row"] : []),
        ...(judged.includes(MEMBERS) ? [] : ["an actor in a table that no role is judged on: members"]),
        ...(judged.some((table) => table !== MEMBERS) ? ["a role that is judged on a row of another table"] : []),
      ];
      for (const table of [LOANS, MEMBERS]) expect(answerTo({ access: accessOf(roleOf("keeper", ground, gates)), write: { table } })).toBe(names.length === 0 ? "planned" : refusedFor(names.join(", nor for ")));
    }
  });

  const parent: Operand = { k: "reach", from: "target", steps: [{ table: BOOKS, via }], column: field("is_lent") };
  const own: Operand = { k: "column", row: "target", column: field("due_at") };
  const change = (onAbsent: Operand): Operand => ({ k: "change", param: LOAN_ID, key: via, type: "uuid", onAbsent });
  const places: readonly (readonly [string, (operand: Operand) => Partial<TableAccess>])[] = [
    ["a transition", (operand) => ({ transitions: [moveOf({ c: "always" }), moveOf(when(operand))] })],
    ["a rule that creates", (operand) => ({ creates: [ruleOf(when(operand))] })],
    ["a rule that writes", (operand) => ({ writes: [ruleOf(when(own, operand))] })],
    ["a rule that deletes", (operand) => ({ deletes: [ruleOf(when(operand))] })],
    ...(["all", "own", "context"] as const).map((scope) => [`a rule that reads ${scope}`, (operand: Operand): Partial<TableAccess> => ({ reads: [readOf({}), readOf({ scope, when: when(operand) })] })] as const),
    ...(["all", "own", "context"] as const).flatMap((scope) => [
      [`a filter of a reader of ${scope}`, (operand: Operand): Partial<TableAccess> => ({ reads: [readOf({}), readOf({ scope, filters: [condOn(own), condOn(operand)] })] })] as const,
      [`a filter of a reader of ${scope} beside a condition`, (operand: Operand): Partial<TableAccess> => ({ reads: [readOf({ scope, when: when(own), filters: [condOn(operand)] })] })] as const,
      [`the condition of a reader of ${scope} beside a filter`, (operand: Operand): Partial<TableAccess> => ({ reads: [readOf({ scope, when: when(operand), filters: [condOn(own)] })] })] as const,
    ]),
  ];
  const withRules = (rules: Partial<TableAccess>, table: QName = LOANS): AccessPlan => ({ ...ROLES, tables: [rulesOf(LOANS), rulesOf(MEMBERS), rulesOf(table, rules)] });
  const deep: Operand = { k: "reach", from: "target", steps: [{ table: BOOKS, via }, { table: MEMBERS, via }], column: via };
  it.each(places)("PL-007 it throws when %s reads another row than the written one and the row of the actor, though the caller names no such guard", (_place, rules) => {
    const others = ([numberedRow("guard", 0), numberedRow("lock", 2), numberedRow("guard", 10), "new", "old"] as const).map((row): Operand => ({ k: "column", row, column: field("is_lent") }));
    for (const table of [LOANS, MEMBERS]) for (const operand of [parent, deep, change(parent), change(change(parent)), change(change(change(parent))), ...others]) expect(answerTo({ access: withRules(rules(operand), table), write: { table } })).toBe(refusedFor("a rule that reads another row"));
  });
  it.each(places)("PL-007 control: %s that reads the row itself, the actor, the time, a parameter, a constant or a change gets its locks", (_place, rules) => {
    const plain: readonly Operand[] = [own, { ...own, row: "actor" }, { k: "actor_id" }, { k: "now" }, TARGET, { k: "literal", type: "text", value: "lent" }, { k: "literal", type: "uuid", value: null }];
    for (const table of [LOANS, MEMBERS]) for (const operand of [...plain, ...plain.map(change), change(change(own))]) expect(answerTo({ access: withRules(rules(operand), table), write: { table } })).toBe("planned");
  });
  it.each([LOANS, MEMBERS])("PL-002 PL-007 every kind of rule with no rule, one that always holds, one that never does, one that reads the row or one that reads a parent, all together: a parent alone refuses a write to $name", (table) => {
    const always: CondOrConst = { c: "always" };
    const each: readonly (readonly CondOrConst[])[] = [[], [always], [{ c: "never" }], [when(own)], [when(parent)]];
    const [reading, refused, wrong] = [each[4] ?? [], refusedFor("a rule that reads another row"), new Set<string>()];
    const pairs = each.flatMap((one) => each.map((other) => [one, other] as const));
    for (const [creates, writes] of pairs) for (const [deletes, transitions] of pairs) for (const reads of each) {
      const kinds = [creates, writes, deletes, transitions, reads];
      const rules = { creates: creates.map(ruleOf), writes: writes.map(ruleOf), deletes: deletes.map(ruleOf), transitions: transitions.map(moveOf), reads: reads.map((one) => readOf({ when: one })) };
      const change: Change = { access: { ...ROLES, tables: [rulesOf(table, rules)] }, write: { table } };
      const expected = kinds.includes(reading) ? refused : "planned";
      for (const answer of kinds.flat().length < 3 ? [answerTo(change)] : saidTwice(change)) if (answer !== expected) wrong.add(`${JSON.stringify(kinds.map((one) => each.indexOf(one)))}: ${answer}`);
    }
    expect([...wrong]).toStrictEqual([]);
  });
  it.each(["all", "own", "context"] as const)("PL-002 PL-007 a rule that reads %s with every condition and every filter: a parent in either refuses, though the condition always or never holds", (scope) => {
    for (const condition of [{ c: "always" }, { c: "never" }, when(own), when(parent)] as const) for (const filters of [[], [own], [parent], [own, parent], [parent, own]]) for (const table of [LOANS, MEMBERS]) {
      const reads = [readOf({ scope, when: condition, filters: filters.map((operand) => condOn(operand)) })];
      const readsParent = filters.includes(parent) || (condition.c === "cond" && JSON.stringify(condition) === JSON.stringify(when(parent)));
      expect(answerTo({ access: { ...ROLES, tables: [rulesOf(table, { reads })] }, write: { table } })).toBe(readsParent ? refusedFor("a rule that reads another row") : "planned");
    }
  });
  it("PL-007 it throws for a table that no rule of access is about", () => {
    const none = refusedFor("a table without rules of access: loans");
    expect(answerTo({ access: { ...ROLES, tables: [] } })).toBe(none);
    expect(answerTo({ access: { ...ROLES, tables: [rulesOf(MEMBERS), rulesOf(named("loans", "exposed"))] } })).toBe(none);
  });
  it("PL-007 control: a parent that the rules of another table read is of no matter", () => {
    expect(answerTo({ access: withRules({ transitions: [moveOf(when(parent))] }, BOOKS) })).toBe("planned");
  });
  it.each<readonly [string, Operand]>([
    ["a parent of the actor", { ...parent, from: "actor" }],
    ["a numbered row inside a change", change({ k: "column", row: numberedRow("guard", 0), column: via })],
    ["the old row inside a change", change({ k: "column", row: "old", column: via })],
  ])("PL-007 it throws for a rule that reads %s", (_what, operand) => {
    expect(answerTo({ access: withRules({ transitions: [moveOf(when(operand))] }) })).toBe(refusedFor("a rule that reads another row"));
  });
  it.each<readonly [string, readonly TableAccess[]]>([
    ["value of a condition", [rulesOf(LOANS, { writes: [ruleOf(when(parent, own))] })]],
    ["rule of a kind", [rulesOf(LOANS, { transitions: [moveOf(when(parent)), moveOf({ c: "always" })] })]],
    ["reader", [rulesOf(LOANS, { reads: [readOf({ when: when(parent) }), readOf({ filters: [condOn(own)] })] })]],
    ["filter", [rulesOf(LOANS, { reads: [readOf({ filters: [condOn(parent), condOn(own)] }), readOf({})] })]],
    ["entry of the table", [rulesOf(LOANS, { transitions: [moveOf(when(parent))] }), rulesOf(LOANS)]],
  ])("PL-007 it throws when the first %s reads another row and the last does not", (_what, tables) => {
    expect(answerTo({ access: { ...ROLES, tables } })).toBe(refusedFor("a rule that reads another row"));
  });
  it("PL-005 it throws for a trigger of every timing, for some columns, and under a condition", () => {
    const plain = triggerOf(LOANS, "update");
    const triggers: readonly TriggerPlan[] = [...(["before", "after", "constraint_deferred"] as const).map((timing) => ({ ...plain, timing })), { ...plain, ofColumns: [via] }, { ...plain, when: condOn(own) }, { ...plain, invariant: idOf("invariant", "one_loan") }];
    for (const trigger of triggers) expect(answerTo({ schema: schemaOf(tableOf(LOANS, { triggers: [trigger] }), tableOf(MEMBERS)) })).toBe(refusedFor("a table with a trigger: loans"));
  });
  it("PL-005 it throws for a trigger that fires on truncate alone", () => {
    const trigger: TriggerPlan = { ...triggerOf(LOANS, "update"), events: ["truncate"] };
    expect(answerTo({ schema: schemaOf(tableOf(LOANS, { triggers: [trigger] }), tableOf(MEMBERS)) })).toBe(refusedFor("a table with a trigger: loans"));
  });
  it("PL-005 it throws for a trigger of every family", () => {
    const { name, fn, table, timing, events, ofColumns, when: none, invariant, locks, alsoWrites } = triggerOf(LOANS, "update");
    const [base, cond] = [{ name, fn, table, timing, events, ofColumns, when: none, invariant, locks, alsoWrites }, condOn(own)];
    const families: { readonly [F in TriggerPlan["family"]]: Extract<TriggerPlan, { family: F }> } = {
      check: { ...base, family: "check", cond },
      copy: { ...base, family: "copy", from: BOOKS, match: [[via, field("id")]], columns: [], remembersOwner: false },
      derive: { ...base, family: "derive", column: via, rule: "append" },
      freeze: { ...base, family: "freeze", columns: [], unless: null },
      refuse_truncate: { ...base, family: "refuse_truncate" },
      ceiling: { ...base, family: "ceiling", scope: [via], max: own, countWhere: null },
      ref: { ...base, family: "ref", end: "owner", cond, anchor: BOOKS },
      cross: { ...base, family: "cross", other: BOOKS, join: [[via, field("id")]], cond },
    };
    for (const trigger of Object.values(families)) expect(answerTo({ schema: schemaOf(tableOf(LOANS, { triggers: [trigger] }), tableOf(MEMBERS)) })).toBe(refusedFor("a table with a trigger: loans"));
  });
  it("PL-005 it finds the table that only grows among two of the name, first, last or of the framework", () => {
    const [plain, grows, refused] = [tableOf(LOANS), tableOf(LOANS, { appendOnly: true }), refusedFor("a table that only grows: loans")];
    for (const tables of [[grows, plain], [plain, grows]]) expect(answerTo({ schema: schemaOf(...tables, tableOf(MEMBERS)) })).toBe(refused);
    expect(answerTo({ schema: { ...LIBRARY, frameworkTables: [grows] } })).toBe(refused);
  });
  it("PL-005 it throws for a table whose personal columns freeze with the owner that a reference names", () => {
    const plain: ForeignKeyPlan = { name: field("loans_member"), column: field("member_id"), references: MEMBERS, onDelete: "restrict", refuseErased: null };
    const erasure = { erasedFlag: field("is_erased"), word: "member_erased", freezesPersonal: false };
    const [refuses, freezes] = [{ ...plain, refuseErased: erasure }, { ...plain, refuseErased: { ...erasure, freezesPersonal: true } }];
    const toBooks = { ...freezes, references: BOOKS };
    const withKeys = (...foreignKeys: readonly ForeignKeyPlan[]): string => answerTo({ schema: schemaOf(tableOf(LOANS, { foreignKeys }), tableOf(MEMBERS)) });
    const refused = refusedFor("a table whose personal columns are frozen by an owner: loans");
    for (const keys of [[freezes], [toBooks], [freezes, plain], [plain, freezes]]) expect(withKeys(...keys)).toBe(refused);
    for (const onDelete of ["restrict", "cascade", "set_null", "set_default", "no_action"] as const) {
      expect(withKeys({ ...freezes, onDelete })).toBe(refused);
      expect(withKeys({ ...refuses, onDelete }, { ...plain, onDelete })).toBe("planned");
    }
    const [first, second] = [tableOf(LOANS), tableOf(LOANS, { foreignKeys: [freezes] })];
    for (const tables of [[first, second], [second, first]]) expect(answerTo({ schema: schemaOf(...tables, tableOf(MEMBERS)) })).toBe(refused);
    expect(answerTo({ schema: { ...LIBRARY, frameworkTables: [second] } })).toBe(refused);
  });

  it.each([MEMBERS, LOANS])("PL-008 a parent in $name is refused as any other: its row is not the one that is locked", (table) => {
    const steps = [{ table, via }];
    for (const some of [steps, [...steps, { table: BOOKS, via }]]) {
      expect(answerTo({ write: { occParents: some } })).toBe(refusedFor("the state of a parent"));
      for (const guardReads of [[{ steps: some }], [{ steps }, { steps: some }]]) expect(answerTo({ write: { guardReads } })).toBe(refusedFor("a guard that reads a parent"));
    }
    const twice = [{ column: via, references: table, value: TARGET }, { column: via, references: BOOKS, value: TARGET }];
    expect(answerTo({ write: { writtenRefs: twice } })).toBe(refusedFor("a reference that is written"));
    for (const createKey of [TARGET, own, change(TARGET), { k: "literal", type: "uuid", value: null }] as const) expect(answerTo({ write: { createKey } })).toBe(refusedFor("the key of a creation"));
    for (const value of [TARGET, { k: "literal", type: "uuid", value: null }] as const) expect(answerTo({ write: { writtenRefs: [{ column: via, references: table, value }] } })).toBe(refusedFor("a reference that is written"));
    expect(answerTo({ access: withRules({ transitions: [moveOf(when({ k: "reach", from: "target", steps, column: via }))] }) })).toBe(refusedFor("a rule that reads another row"));
  });
  it("PL-006 it looks at the gates of a role that needs nothing but the row of the actor", () => {
    expect(answerTo({ access: accessOf(roleOf("member", { g: "actor_row", actorTable: MEMBERS, claim: null }, [claimOf(BOOKS)])) })).toBe(refusedFor("a role that is judged on a row of another table"));
  });
  it("PL-005 a table whose name only begins like the written one is another table", () => {
    const log = named("loans_log");
    expect(answerTo({ schema: schemaOf(tableOf(LOANS), tableOf(MEMBERS), tableOf(log, { triggers: [triggerOf(log, "update")] })) })).toBe("planned");
    expect(answerTo({ schema: schemaOf(tableOf(log), tableOf(MEMBERS)) })).toBe(refusedFor("a table that the spec does not make: loans"));
  });

  const near = ({ schema, name }: QName): readonly QName[] => [
    ...(["base", "exposed", "platform_auth"] as const).filter((slot) => slot !== schema).map((slot) => ({ schema: slot, name })),
    ...[name.slice(1), name.slice(0, -1), `old_${name}`, `${name}_log`].map((other) => named(other)),
  ];
  it.each(near(LOANS))("PL-005 PL-007 the table $schema.$name is not the written one", (other) => {
    expect(answerTo({ schema: schemaOf(tableOf(other), tableOf(MEMBERS)) })).toBe(refusedFor("a table that the spec does not make: loans"));
    expect(answerTo({ access: { ...ROLES, tables: [rulesOf(other)] } })).toBe(refusedFor("a table without rules of access: loans"));
    expect(answerTo({ schema: { ...LIBRARY, frameworkTables: [tableOf(other, { origin: "framework", appendOnly: true })] } })).toBe("planned");
    expect(answerTo({ access: { ...ROLES, tables: [rulesOf(LOANS), rulesOf(other, { writes: [ruleOf(when(parent))] })] } })).toBe("planned");
  });
  it.each(near(MEMBERS))("PL-001 PL-003 PL-006 the table $schema.$name is not the one of the actor", (other) => {
    expect(answerTo({ schema: schemaOf(tableOf(LOANS), tableOf(MEMBERS), tableOf(other)), access: { ...ROLES, tables: [rulesOf(other)] }, write: { table: other } })).toBe("planned");
    const judged = accessOf(roleOf("member", { g: "actor_row", actorTable: other, claim: claimOf(other) }, [claimOf(other)]), roleOf("librarian", claimOf(other)));
    expect(answerTo({ schema: schemaOf(tableOf(LOANS), tableOf(other)), access: judged, write: { actorTable: other } })).toBe("planned");
    expect(answerTo({ schema: schemaOf(tableOf(LOANS), tableOf(MEMBERS), tableOf(other)), access: { ...judged, tables: [rulesOf(MEMBERS)] }, write: { actorTable: other, table: MEMBERS } })).toBe("planned");
    expect(answerTo({ schema: schemaOf(tableOf(LOANS), tableOf(other)) })).toBe(refusedFor("an actor in a table that the spec does not make: members"));
    expect(answerTo({ access: accessOf(LIBRARIAN, roleOf("keeper", claimOf(other))) })).toBe(refusedFor("a role that is judged on a row of another table"));
    expect(answerTo({ access: accessOf(roleOf("keeper", claimOf(other))) })).toBe(refusedFor("an actor in a table that no role is judged on: members, nor for a role that is judged on a row of another table"));
  });

  const [triggered, referring] = [{ triggers: [triggerOf(LOANS, "update")] }, { writtenRefs: [{ column: via, references: BOOKS, value: TARGET }] }] as const;
  const freezing: ForeignKeyPlan = { name: field("loans_member"), column: via, references: MEMBERS, onDelete: "restrict", refuseErased: { erasedFlag: field("is_erased"), word: "member_erased", freezesPersonal: true } };
  const withTable = (change: Partial<TablePlan>): Change => ({ schema: schemaOf(tableOf(LOANS, change), tableOf(MEMBERS)) });
  /** Every reason that the design has for a lock: planned, or an input that needs it and what is then refused. The type asks for a line for a new reason. */
  const REASONS: Readonly<Record<LockReason, "planned" | readonly [Change, string]>> = {
    actor: "planned",
    target: "planned",
    occ_parent: [{ write: { occParents: [{ table: BOOKS, via }] } }, "the state of a parent"],
    guard_parent: [{ write: { guardReads: [{ steps: [{ table: BOOKS, via }] }] } }, "a guard that reads a parent"],
    create_key: [{ write: { createKey: TARGET } }, "the key of a creation"],
    closure_trigger: [withTable(triggered), "a table with a trigger: loans"],
    closure_cascade: [{ write: { kind: "delete" } }, "a write of the kind delete"],
    trigger_decl: [withTable(triggered), "a table with a trigger: loans"],
    copy_source: [{ write: { kind: "insert" } }, "a write of the kind insert"],
    ref_anchor: [{ write: referring }, "a reference that is written"],
    erased_link: [{ write: referring }, "a reference that is written"],
    frozen_owner: [withTable({ foreignKeys: [freezing] }), "a table whose personal columns are frozen by an owner: loans"],
  };
  it("PL-008 each reason of the design for a lock is planned or refused by name, and none is left out", () => {
    expect(new Set(planned().plan.statements.flatMap(({ why }) => why))).toStrictEqual(new Set(Object.entries(REASONS).flatMap(([reason, line]) => (line === "planned" ? [reason] : []))));
    for (const line of Object.values(REASONS)) if (line !== "planned") expect(answerTo(line[0])).toBe(refusedFor(line[1]));
  });

  it("PL-008 control: what comes near a reason and does not need its lock leaves the two that are planned", () => {
    const near: readonly Change[] = [
      withTable({ foreignKeys: [{ ...freezing, refuseErased: null }] }),
      withTable({ foreignKeys: [{ ...freezing, onDelete: "cascade", refuseErased: { erasedFlag: field("is_erased"), word: "member_erased", freezesPersonal: false } }] }),
      { schema: schemaOf(tableOf(LOANS), tableOf(MEMBERS), tableOf(BOOKS, { triggers: [triggerOf(BOOKS, "update")] })) },
      { write: { kind: "update", occParents: [], guardReads: [], writtenRefs: [], createKey: null } },
    ];
    for (const change of near) {
      expect(answerTo(change)).toBe("planned");
      expect(planned(change).plan.statements.map(({ why }) => why)).toStrictEqual([["actor"], ["target"]]);
    }
  });

  /** One thing about the plans, for a write to the table that is given. `null` takes the entry of the table away. */
  interface Part { readonly write?: Partial<WriteShape>; readonly table?: Partial<TablePlan> | null; readonly actor?: Partial<TablePlan>; readonly others?: readonly TablePlan[]; readonly framework?: readonly TablePlan[]; readonly rules?: Partial<TableAccess> | null; readonly otherRules?: readonly TableAccess[]; readonly roles?: readonly RolePlan[] }
  const made = (table: QName, parts: readonly Part[]): Change => {
    const [plan, rules] = [parts.map((part) => part.table), parts.map((part) => part.rules)];
    const isActor = table.name === MEMBERS.name;
    const change: Partial<TablePlan> = Object.assign({}, ...plan, ...(isActor ? parts.map(({ actor }) => actor) : []));
    const tables = [...(plan.includes(null) ? [] : [tableOf(table, change)]), ...(isActor ? [] : [tableOf(MEMBERS, Object.assign({}, ...parts.map(({ actor }) => actor)))]), ...parts.flatMap(({ others = [] }) => others)];
    const roles = parts.flatMap((part) => part.roles ?? []);
    return {
      write: Object.assign({ table }, ...parts.map(({ write }) => write)),
      schema: { ...schemaOf(...tables), frameworkTables: parts.flatMap(({ framework = [] }) => framework) },
      access: { ...accessOf(...(parts.some((part) => part.roles !== undefined) ? roles : [LIBRARIAN, MEMBER])), tables: [...(rules.includes(null) ? [] : [rulesOf(table, Object.assign({}, ...rules))]), ...parts.flatMap(({ otherRules = [] }) => otherRules)] },
    };
  };
  /** Every shape that gets no locks, in the order in which their names are said. */
  const shapesOf = (table: QName): readonly (readonly [string, Part])[] => [
    ["a write of the kind insert", { write: { kind: "insert" } }],
    ["a target that no parameter names", { write: { target: { k: "actor_id" } } }],
    ["the state of a parent", { write: { occParents: [{ table: BOOKS, via }] } }],
    ["a guard that reads a parent", { write: { guardReads: [{ steps: [{ table: BOOKS, via }] }] } }],
    ["a reference that is written", { write: referring }],
    ["the key of a creation", { write: { createKey: TARGET } }],
    ["a row that is captured", { write: { captures: true } }],
    [`a table that is written by hand or by the framework: ${table.name}`, { framework: [tableOf(table, { origin: "framework" })] }],
    [`a table with a trigger: ${table.name}`, { table: triggered }],
    [`a table that only grows: ${table.name}`, { table: { appendOnly: true } }],
    [`a table whose personal columns are frozen by an owner: ${table.name}`, { table: { foreignKeys: [freezing] } }],
    ["a rule that reads another row", { rules: { writes: [ruleOf(when(parent))] } }],
    ["a role that is not judged on the actor's own row", { roles: [LIBRARIAN, roleOf("system", { g: "session", kind: "system" })] }],
    ["a role that is judged on a row of another table", { roles: [LIBRARIAN, roleOf("keeper", claimOf(BOOKS))] }],
  ];
  const NOT_MADE = "an actor in a table that the spec does not make: members";
  /** The shapes that cannot meet every other: what each takes the place of. */
  const insteadOf = (table: QName): readonly (readonly [string, Part, (name: string) => boolean])[] => [
    ["a write of the kind delete", { write: { kind: "delete" } }, (name) => name.startsWith("a write")],
    [`a table that the spec does not make: ${table.name}`, { table: null }, (name) => /a table with a trigger|only grows|frozen/u.test(name)],
    [`a table without rules of access: ${table.name}`, { rules: null }, (name) => name.startsWith("a rule")],
    ["an actor without a table", { write: { actorTable: null } }, (name) => name.startsWith("a role that is judged on a row")],
    ["an actor in a table that no role is judged on: members", { roles: [] }, (name) => name.startsWith("a role")],
  ];
  const order = ["a write of", "a target", "the state", "a guard", "a reference", "the key", "a row that", "a table that the", "a table that is", "a table with a", "a table that only", "a table whose", "a table without", "a rule", "a role that is not", "an actor without", "an actor in a table that the", "an actor in a table that no", "a role that is judged"];
  const placeOf = (name: string): number => order.findIndex((start) => name.startsWith(start));
  /** The whole answer for these shapes. A table that is not of the spec is named twice when it is the actor's too. */
  const namesOf = (table: QName, names: readonly string[]): string => {
    const actorToo = table === MEMBERS && !names.includes("an actor without a table") && names.some((name) => /^a table that (?:the spec|is written)/u.test(name)) ? [NOT_MADE] : [];
    return refusedFor([...names, ...actorToo].toSorted((a, b) => placeOf(a) - placeOf(b)).join(", nor for "));
  };

  /** What is beside the shape that gets its locks, and changes nothing about them. */
  const [jobs, log] = [named("jobs"), named("loans_log")];
  const besideOf = (table: QName): readonly (readonly [string, Part])[] => [
    ["another table with everything that is refused", { others: [tableOf(BOOKS, { origin: "hand_written", appendOnly: true, foreignKeys: [freezing], triggers: [triggerOf(BOOKS, "update")] }), tableOf(log, { appendOnly: true })] }],
    ["a table of the framework that only grows", { framework: [tableOf(jobs, { origin: "framework", appendOnly: true, foreignKeys: [freezing], triggers: [triggerOf(jobs, "update")] })] }],
    ["the same names in another schema", { others: [LOANS, MEMBERS].map(({ name }) => tableOf({ schema: "exposed", name }, { origin: "hand_written", appendOnly: true, foreignKeys: [freezing], triggers: [triggerOf(LOANS, "update")] })) }],
    ["a second table of the name", { others: [tableOf(table)] }],
    ["references that freeze nothing", { table: { foreignKeys: [{ ...freezing, refuseErased: null }] } }],
    ["rules that read the row, the actor, the time, or never hold", { rules: { creates: [ruleOf(when(own)), ruleOf({ c: "never" })], deletes: [ruleOf(when({ k: "actor_id" }))], reads: [readOf({ filters: [condOn({ k: "now" }), condOn(own)] }), readOf({ when: when(own) })] } }],
    ["rules of another table that read a parent", { otherRules: [rulesOf(BOOKS, { reads: [readOf({ when: when(parent) })] })] }],
  ];
  /** The first is refused when the write is to the table of the actor: it is then a table that is written. */
  const ofActor: readonly (readonly [string, Part])[] = [
    ["an actor's table with everything but its origin", { actor: { appendOnly: true, foreignKeys: [freezing], triggers: [triggerOf(MEMBERS, "update")] } }],
    ["only the role that asks for no more than the row", { roles: [MEMBER] }],
    ["only the role that asks for a value of the row", { roles: [LIBRARIAN] }],
    ["two gates on the actor's table", { roles: [roleOf("keeper", claimOf(MEMBERS), [claimOf(MEMBERS), claimOf(MEMBERS, ["chief"])])] }],
  ];
  it.each([LOANS, MEMBERS])("PL-001 PL-003 control: what stands beside a write to $name changes nothing about its answer, each alone and all at once", (table) => {
    const beside = [...besideOf(table), ...ofActor.slice(table === MEMBERS ? 1 : 0)];
    for (const [what, part] of beside) expect([what, answerTo(made(table, [part]))]).toStrictEqual([what, "planned"]);
    expect(answerTo(made(table, beside.map(([, part]) => part)))).toBe("planned");
  });
  it.each([LOANS, MEMBERS])("PL-003 PL-004 each shape is refused by its name for a write to $name, alone and with everything that may stand beside it", (table) => {
    const beside = besideOf(table).map(([, part]) => part);
    for (const [name, part] of shapesOf(table)) {
      expect(answerTo(made(table, [part]))).toBe(namesOf(table, [name]));
      expect(answerTo(made(table, [...beside, part]))).toBe(namesOf(table, [name]));
    }
    for (const [name, part] of insteadOf(table)) expect(answerTo(made(table, [part]))).toBe(namesOf(table, [name]));
  });
  it.each([LOANS, MEMBERS])("PL-004 every name is said when all shapes meet, and when any two do, for a write to $name", (table) => {
    const shapes = shapesOf(table);
    expect(answerTo(made(table, shapes.map(([, part]) => part)))).toBe(namesOf(table, shapes.map(([name]) => name)));
    for (const [name, part, isReplaced] of insteadOf(table)) {
      const others = shapes.filter((shape) => !isReplaced(shape[0]));
      expect(others.length).toBeLessThan(shapes.length);
      expect(answerTo(made(table, [...others.map(([, other]) => other), part]))).toBe(namesOf(table, [...others.map((shape) => shape[0]), name]));
    }
    const isOfActor = (name: string): boolean => name.startsWith("an actor");
    for (const [first, one] of insteadOf(table)) for (const [second, other] of insteadOf(table)) {
      if (first !== second && !(isOfActor(first) && isOfActor(second))) expect(answerTo(made(table, [one, other]))).toBe(namesOf(table, [first, second]));
    }
    for (const [first, one] of shapes) for (const [second, other] of shapes) if (first !== second) expect(answerTo(made(table, [one, other]))).toBe(namesOf(table, [first, second]));
  });
  it.each([LOANS, MEMBERS])("PL-004 lists of three change no answer for a write to $name, and three of a shape are refused like one", (table) => {
    const three = <T>(one: T): readonly T[] => [one, one, one];
    const rule = ruleOf(when(own));
    const long: Part = {
      table: { foreignKeys: three({ ...freezing, refuseErased: null }) }, others: three(tableOf(BOOKS)), framework: three(tableOf(jobs, { origin: "framework" })), otherRules: three(rulesOf(BOOKS)),
      rules: { creates: three(rule), writes: three(rule), deletes: three(rule), transitions: three(moveOf(when(own))), reads: three(readOf({ when: when(own), filters: three(condOn(own)) })) },
      roles: three(roleOf("keeper", claimOf(MEMBERS), three(claimOf(MEMBERS)))),
    };
    expect(answerTo(made(table, [long]))).toBe("planned");
    for (const [name, part] of [...shapesOf(table), ...insteadOf(table)]) if (part.roles?.length !== 0) expect(answerTo(made(table, [long, part]))).toBe(namesOf(table, [name]));
    const many: readonly (readonly [string, Part])[] = [
      ["the state of a parent", { write: { occParents: three({ table: BOOKS, via }) } }],
      ["a guard that reads a parent", { write: { guardReads: three({ steps: [{ table: BOOKS, via }] }) } }],
      ["a reference that is written", { write: { writtenRefs: three({ column: via, references: BOOKS, value: TARGET }) } }],
      [`a table with a trigger: ${table.name}`, { table: { triggers: three(triggerOf(table, "update")) } }],
      [`a table whose personal columns are frozen by an owner: ${table.name}`, { table: { foreignKeys: three(freezing) } }],
      ["a rule that reads another row", { rules: { writes: three(ruleOf(when(parent))) } }],
    ];
    for (const [name, part] of many) expect(answerTo(made(table, [long, { otherRules: three(rulesOf(table)) }, part]))).toBe(namesOf(table, [name]));
  });
  it.each([0, 1, 2])("PL-004 in every list of three, the one entry at place %i that gets no locks is enough", (place) => {
    const alone = <T>(bad: T, good: readonly [T, T]): readonly T[] => [...good.slice(0, place), bad, ...good.slice(place)];
    const parentRule = "a rule that reads another row";
    const conditions = [[{ c: "always" }, { c: "never" }], [{ c: "never" }, when(own)], [when(own), { c: "always" }]] as const satisfies readonly (readonly [CondOrConst, CondOrConst])[];
    const lists: readonly (readonly [string, (table: QName) => Part])[] = [
      ...conditions.flatMap(([one, other]) => {
        const three = alone<CondOrConst>(when(parent), [one, other]);
        return [{ creates: three.map(ruleOf) }, { writes: three.map(ruleOf) }, { deletes: three.map(ruleOf) }, { transitions: three.map(moveOf) }, { reads: three.map((condition) => readOf({ when: condition })) }].map((rules) => [parentRule, () => ({ rules })] as const);
      }),
      [parentRule, () => ({ rules: { reads: [readOf({ filters: alone(condOn(parent), [condOn(own), condOn(own)]) })] } })],
      [parentRule, () => ({ rules: { reads: alone(readOf({ filters: [condOn(parent)] }), [readOf({}), readOf({ filters: [condOn(own)] })]) } })],
      [parentRule, () => ({ rules: { writes: [ruleOf(when(...alone<Operand>(parent, [own, { k: "now" }])))] } })],
      ["a role that is judged on a row of another table", () => ({ roles: alone(roleOf("keeper", claimOf(BOOKS)), [LIBRARIAN, MEMBER]) })],
      ["a role that is judged on a row of another table", () => ({ roles: [roleOf("keeper", claimOf(MEMBERS), alone(claimOf(BOOKS), [claimOf(MEMBERS), claimOf(MEMBERS, ["chief"])]))] })],
      ["a role that is not judged on the actor's own row", () => ({ roles: alone(roleOf("system", { g: "session", kind: "system" }), [LIBRARIAN, MEMBER]) })],
    ];
    for (const [name, part] of lists) for (const table of [LOANS, MEMBERS]) expect(answerTo(made(table, [part(table)]))).toBe(namesOf(table, [name]));
    const [plain, blank] = [{ ...freezing, refuseErased: null }, tableOf(LOANS)];
    const tables: readonly (readonly [string, readonly TablePlan[]])[] = [
      ["a table with a trigger: loans", alone(tableOf(LOANS, triggered), [blank, blank])],
      ["a table that only grows: loans", alone(tableOf(LOANS, { appendOnly: true }), [blank, blank])],
      ["a table that is written by hand or by the framework: loans", alone(tableOf(LOANS, { origin: "hand_written" }), [blank, blank])],
      ["a table whose personal columns are frozen by an owner: loans", alone(tableOf(LOANS, { foreignKeys: [freezing] }), [blank, blank])],
      ["a table whose personal columns are frozen by an owner: loans", [tableOf(LOANS, { foreignKeys: alone<ForeignKeyPlan>(freezing, [plain, plain]) })]],
    ];
    for (const [name, those] of tables) {
      expect(answerTo({ schema: schemaOf(...those, tableOf(MEMBERS)) })).toBe(refusedFor(name));
      expect(answerTo({ schema: { ...LIBRARY, frameworkTables: those } })).toBe(refusedFor(name));
    }
    expect(answerTo({ schema: schemaOf(tableOf(LOANS), ...alone(tableOf(MEMBERS, { origin: "hand_written" }), [tableOf(MEMBERS), tableOf(MEMBERS)])) })).toBe(refusedFor(NOT_MADE));
    expect(answerTo({ access: { ...ROLES, tables: alone(rulesOf(LOANS, { transitions: [moveOf(when(parent))] }), [rulesOf(LOANS), rulesOf(LOANS)]) } })).toBe(refusedFor(parentRule));
  });
  it.each(["framework", "hand_written"] as const)("PL-004 every name is said when one table of the origin %s has all that a table can have", (origin) => {
    const answer = answerTo(withTable({ origin, ...triggered, appendOnly: true, foreignKeys: [freezing] }));
    expect(answer).toBe(namesOf(LOANS, shapesOf(LOANS).map(([name]) => name).filter((name) => name.startsWith("a table"))));
  });
  it("PL-004 a shape that is there twice is named once, and the function is the one of the write", () => {
    const twice = { ...triggered, appendOnly: true, foreignKeys: [freezing, freezing] };
    const schema = schemaOf(tableOf(LOANS, twice), tableOf(LOANS, twice), tableOf(MEMBERS));
    const access = accessOf(roleOf("one", claimOf(BOOKS)), roleOf("other", claimOf(BOOKS)), LIBRARIAN);
    const fn = functionKey(named("lend", "exposed"), ["uuid", "text"]);
    expect(answerTo({ schema, access, write: { fn } })).toBe("No locks are planned for exposed.lend(uuid,text): this version does not lock for a table with a trigger: loans, nor for a table that only grows: loans, nor for a table whose personal columns are frozen by an owner: loans, nor for a role that is judged on a row of another table.");
  });
});
