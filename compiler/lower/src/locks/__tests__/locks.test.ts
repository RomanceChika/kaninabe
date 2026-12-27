import { planLocks } from "@kaninabe/lower/locks";
import { numberedRow, paramName } from "@kaninabe/plan";
import type { AccessPlan, ForeignKeyPlan, LockReason, Operand, QName, SchemaPlan, TableAccess, TablePlan, TriggerPlan, WriteShape } from "@kaninabe/plan";
import { describe, expect, it } from "vitest";
import { accessOf, BOOKS, claimOf, condOn, field, GIVE_BACK, LIBRARIAN, LIBRARY, LOANS, MEMBER, MEMBERS, moveOf, named, readOf, roleOf, ROLES, ruleOf, rulesOf, schemaOf, tableOf, TARGET, triggerOf, when } from "./library.ts";

const LOAN_ID = paramName(field("p_loan_id"));

interface Change { readonly schema?: SchemaPlan; readonly access?: AccessPlan; readonly write?: Partial<WriteShape> }
const planned = ({ schema = LIBRARY, access = ROLES, write = {} }: Change = {}): ReturnType<typeof planLocks> => planLocks({ schema, access, write: { ...GIVE_BACK, ...write } });
/** What is said about the change, or `planned` when it gets its locks. */
const answerTo = (change: Change): string => {
  try {
    planned(change);
    return "planned";
  } catch (error) {
    return error instanceof Error ? error.message : "no error";
  }
};
const HEAD = "No locks are planned for exposed.apply_loan_transition(uuid): ";
const refusedFor = (what: string): string => `${HEAD}this version does not lock for ${what}.`;

const ACTOR_ROW = { by: "id", value: { k: "actor_id" } };
const locksOf = (actorTable: QName, table: QName, target: Operand): unknown => ({
  plan: { statements: [{ table: actorTable, mode: "share", rows: [ACTOR_ROW], orderById: false, why: ["actor"] }, { table, mode: "update", rows: [{ by: "id", value: target }], orderById: false, why: ["target"] }] },
  problems: [],
});

describe("the locks of a change of one row", () => {
  it("PL-001 the actor's own row comes first and is shared, and the row that changes comes second and is held for the update", () => {
    expect(planned()).toStrictEqual(locksOf(MEMBERS, LOANS, TARGET));
  });
  it("PL-001 control: the names of the tables do not decide the order, and what is written decides the second lock", () => {
    const [first, last] = [named("a"), named("z")];
    const schema = schemaOf(tableOf(first), tableOf(last));
    for (const [actorTable, table] of [[first, last], [last, first]] as const) {
      const access = { ...accessOf(roleOf("member", claimOf(actorTable))), tables: [rulesOf(table)] };
      expect(planned({ schema, access, write: { table, actorTable } })).toStrictEqual(locksOf(actorTable, table, TARGET));
    }
    expect(planned({ write: { table: BOOKS } })).toStrictEqual(locksOf(MEMBERS, BOOKS, TARGET));
  });
  it("PL-002 the plans that were given stay as they were, and the same input gives the same locks", () => {
    const given = { schema: schemaOf(tableOf(LOANS), tableOf(MEMBERS), tableOf(BOOKS)), access: accessOf(LIBRARIAN, MEMBER, roleOf("a_role", claimOf(MEMBERS), [claimOf(MEMBERS)])), write: { ...GIVE_BACK } };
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
    expect(planned({ write: { table: MEMBERS } })).toStrictEqual({
      plan: { statements: [{ table: MEMBERS, mode: "update", rows: [ACTOR_ROW, { by: "id", value: TARGET }], orderById: true, why: ["actor", "target"] }] },
      problems: [{
        id: "PL2", class: "unsupported", at: GIVE_BACK.at, subject: { kind: "table", id: "members" }, message: "An operation on `members` also reads the actor's own row from it, to judge the role.",
        fix: "This version does not support it: move the state that the operation changes to another entity than the actor `members`, or ground the roles in a field of another entity.",
      }],
    });
  });
  it("PL-003 the shapes that get no locks are refused before it, so it is a finding of the spec alone", () => {
    const write = { table: MEMBERS };
    expect(answerTo({ write, schema: schemaOf(tableOf(MEMBERS, { triggers: [triggerOf(MEMBERS, "update")] })) })).toBe(refusedFor("a table with a trigger: members"));
    expect(answerTo({ write: { ...write, captures: true } })).toBe(refusedFor("a row that is captured"));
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
    expect(answerTo({ access: accessOf(LIBRARIAN, roleOf("keeper", claimOf(BOOKS))) })).toBe(refusedFor(elsewhere));
    expect(answerTo({ access: accessOf(LIBRARIAN, roleOf("keeper", { g: "actor_row", actorTable: BOOKS, claim: null })) })).toBe(refusedFor(elsewhere));
    expect(answerTo({ access: accessOf(LIBRARIAN, roleOf("keeper", { g: "actor_row", actorTable: MEMBERS, claim: claimOf(BOOKS) })) })).toBe(refusedFor(elsewhere));
    expect(answerTo({ access: accessOf(LIBRARIAN, roleOf("keeper", claimOf(MEMBERS), [claimOf(BOOKS)])) })).toBe(refusedFor(elsewhere));
    expect(answerTo({ access: accessOf(LIBRARIAN, roleOf("keeper", claimOf(named("members", "exposed")))) })).toBe(refusedFor(elsewhere));
  });
  it("PL-006 control: every ground and gate on the same table gets its locks, each one alone too", () => {
    const whole = roleOf("keeper", { g: "actor_row", actorTable: MEMBERS, claim: claimOf(MEMBERS) }, [claimOf(MEMBERS)]);
    for (const roles of [[LIBRARIAN], [MEMBER], [whole], [LIBRARIAN, MEMBER, whole]]) expect(answerTo({ access: accessOf(...roles) })).toBe("planned");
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

  const parent: Operand = { k: "reach", from: "target", steps: [{ table: BOOKS, via }], column: field("is_lent") };
  const own: Operand = { k: "column", row: "target", column: field("due_at") };
  const change = (onAbsent: Operand): Operand => ({ k: "change", param: LOAN_ID, key: via, type: "uuid", onAbsent });
  const places: readonly (readonly [string, (operand: Operand) => Partial<TableAccess>])[] = [
    ["a transition", (operand) => ({ transitions: [moveOf({ c: "always" }), moveOf(when(operand))] })],
    ["a rule that creates", (operand) => ({ creates: [ruleOf(when(operand))] })],
    ["a rule that writes", (operand) => ({ writes: [ruleOf(when(own, operand))] })],
    ["a rule that deletes", (operand) => ({ deletes: [ruleOf(when(operand))] })],
    ["a rule that reads", (operand) => ({ reads: [readOf({}), readOf({ when: when(operand) })] })],
    ["a filter of a reader", (operand) => ({ reads: [readOf({}), readOf({ filters: [condOn(own), condOn(operand)] })] })],
  ];
  const withRules = (rules: Partial<TableAccess>, table: QName = LOANS): AccessPlan => ({ ...ROLES, tables: [rulesOf(LOANS), rulesOf(table, rules)] });
  it.each(places)("PL-007 it throws when %s reads another row than the written one and the row of the actor, though the caller names no such guard", (_place, rules) => {
    const others = ([numberedRow("guard", 0), numberedRow("lock", 2), "new", "old"] as const).map((row): Operand => ({ k: "column", row, column: field("is_lent") }));
    for (const operand of [parent, change(parent), change(change(parent)), ...others]) expect(answerTo({ access: withRules(rules(operand)) })).toBe(refusedFor("a rule that reads another row"));
  });
  it.each(places)("PL-007 control: %s that reads the row itself, the actor, the time or a change gets its locks", (_place, rules) => {
    for (const operand of [own, { ...own, row: "actor" }, change(own), { k: "actor_id" }, { k: "now" }] as const) expect(answerTo({ access: withRules(rules(operand)) })).toBe("planned");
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
  it("PL-007 control: a parameter, a constant, and a rule that never holds get their locks", () => {
    const operands: readonly Operand[] = [TARGET, { k: "literal", type: "text", value: "lent" }, { k: "literal", type: "uuid", value: null }, change(TARGET)];
    for (const condition of [...operands.map((operand) => when(operand)), { c: "never" }] as const) expect(answerTo({ access: withRules({ transitions: [moveOf(condition)] }) })).toBe("planned");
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
    expect(withKeys(refuses, plain)).toBe("planned");
    const [first, second] = [tableOf(LOANS), tableOf(LOANS, { foreignKeys: [freezes] })];
    for (const tables of [[first, second], [second, first]]) expect(answerTo({ schema: schemaOf(...tables, tableOf(MEMBERS)) })).toBe(refused);
    expect(answerTo({ schema: { ...LIBRARY, frameworkTables: [second] } })).toBe(refused);
  });

  it("PL-008 a parent in the table of the actor is refused as any other: its row is not the one of the actor", () => {
    const toMembers = [{ table: MEMBERS, via }];
    expect(answerTo({ write: { occParents: toMembers } })).toBe(refusedFor("the state of a parent"));
    expect(answerTo({ write: { guardReads: [{ steps: toMembers }] } })).toBe(refusedFor("a guard that reads a parent"));
    expect(answerTo({ write: { writtenRefs: [{ column: via, references: MEMBERS, value: TARGET }] } })).toBe(refusedFor("a reference that is written"));
    expect(answerTo({ access: withRules({ transitions: [moveOf(when({ k: "reach", from: "target", steps: toMembers, column: field("is_librarian") }))] }) })).toBe(refusedFor("a rule that reads another row"));
  });
  it("PL-006 it looks at the gates of a role that needs nothing but the row of the actor", () => {
    expect(answerTo({ access: accessOf(roleOf("member", { g: "actor_row", actorTable: MEMBERS, claim: null }, [claimOf(BOOKS)])) })).toBe(refusedFor("a role that is judged on a row of another table"));
  });
  it("PL-005 a table whose name only begins like the written one is another table", () => {
    const log = named("loans_log");
    expect(answerTo({ schema: schemaOf(tableOf(LOANS), tableOf(MEMBERS), tableOf(log, { triggers: [triggerOf(log, "update")] })) })).toBe("planned");
    expect(answerTo({ schema: schemaOf(tableOf(log), tableOf(MEMBERS)) })).toBe(refusedFor("a table that the spec does not make: loans"));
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
});
