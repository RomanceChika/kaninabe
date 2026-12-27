import { fixedIdent, functionKey, idOf, madeFunction, paramName } from "@kaninabe/plan";
import type { planLocks } from "@kaninabe/lower/locks";
import type { AccessPlan, ColumnPlan, Cond, CondOrConst, ConstraintPlan, ExclusionPlan, Ident, IndexPlan, LoweredRule, Operand, QName, ReadVisibility, RoleGround, RolePlan, SchemaPlan, SchemaSlot, TableAccess, TablePlan, TriggerPlan, WriteShape } from "@kaninabe/plan";

export const named = (name: string, schema: SchemaSlot = "base"): QName => ({ schema, name: fixedIdent(name) });
export const [LOANS, MEMBERS, BOOKS] = [named("loans"), named("members"), named("books")];
export const TARGET: Operand = { k: "param", name: paramName(fixedIdent("p_id")) };
const AT = { file: "docs/specs/domain/loan/loan.state_spec.md", pointer: "machine" };

export const tableOf = (name: QName, change: Partial<TablePlan> = {}): TablePlan => ({
  name, aggregate: null, origin: "spec", columns: [], primaryKey: [fixedIdent("id")], constraints: [], indexes: [], foreignKeys: [], exclusions: [], triggers: [], appendOnly: false, provenance: [AT], ...change,
});
export const schemaOf = (...tables: readonly TablePlan[]): SchemaPlan => ({ tables, frameworkTables: [], views: [], sequences: [] });
/** A trigger that does nothing but exist. */
export const triggerOf = (table: QName, event: "insert" | "update" | "delete"): TriggerPlan => ({
  name: fixedIdent("loans_freeze"), fn: madeFunction(named("loans_freeze"), [], []), table, timing: "before", events: [event], ofColumns: [], when: null, invariant: null, locks: [], alsoWrites: [], family: "freeze", columns: [], unless: null,
});

export const field = (name: string): Ident => fixedIdent(name);
export const claimOf = (actorTable: QName, values: readonly string[] | null = null): Extract<RoleGround, { g: "claim" }> => ({ g: "claim", actorTable, field: field(values === null ? "is_librarian" : "rank"), values });
export const roleOf = (id: string, ground: RoleGround, gates: RolePlan["gates"] = []): RolePlan => ({ id: idOf("role", id), ground, gates });
export const LIBRARIAN = roleOf("librarian", claimOf(MEMBERS));
export const MEMBER = roleOf("member", { g: "actor_row", actorTable: MEMBERS, claim: null });

/** A condition that reads these values, whatever its operands. */
export const condOn = (...operands: readonly Operand[]): Cond => {
  const names = operands.map((_operand, index) => `value${String(index)}`);
  return { ast: { kind: "null", path: "value0", span: { offset: 0, length: 14 } }, bind: Object.fromEntries(operands.map((operand, index) => [names[index], operand])), kinds: Object.fromEntries(names.map((name) => [name, "ref"])), source: "value0 is null" };
};
export const when = (...operands: readonly Operand[]): CondOrConst => ({ c: "cond", cond: condOn(...operands) });
export const ruleOf = (condition: CondOrConst): LoweredRule => ({ id: idOf("rule", "loan"), index: 0, by: [], actorBound: [], when: condition, guard: null, guardSource: null, fields: null, effects: [], origin: AT });
export const readOf = (change: Partial<ReadVisibility>): ReadVisibility => ({ rule: idOf("rule", "loan_read"), role: idOf("role", "member"), scope: "all", filters: [], when: { c: "always" }, guard: null, hidden: [], ...change });
export const moveOf = (condition: CondOrConst): TableAccess["transitions"][number] => ({ event: idOf("event", "return_loan"), machine: "loan", stateColumn: fixedIdent("state"), from: ["on_loan"], to: "returned", rule: ruleOf(condition) });
export const rulesOf = (table: QName, change: Partial<TableAccess> = {}): TableAccess => ({ table, aggregate: idOf("aggregate", "loan"), creates: [], writes: [], deletes: [], transitions: [], reads: [], policies: [], sessionAlive: false, ...change });

export const accessOf = (...roles: readonly RolePlan[]): AccessPlan => ({
  roles, closure: {}, helpers: [], tables: [LOANS, MEMBERS, BOOKS].map((table) => rulesOf(table)), roleTables: { implications: {}, gates: {}, authenticated: null, claims: [] },
  grants: { tables: [], sweep: { schemas: [] }, sequences: "none_for_surface_roles", schemaCreate: "none_for_surface_roles", temp: "none_for_surface_roles_and_public", exposure: { exposedSchemas: ["exposed"], otherApis: "dropped", publicationTables: "none" } },
});

/** A member gives a loan back: one row of `loans` changes, and the role is judged on the row of the person in `members`. */
export const GIVE_BACK: WriteShape = {
  fn: functionKey(named("apply_loan_transition", "exposed"), ["uuid"]), table: LOANS, kind: "update", target: TARGET, actorTable: MEMBERS,
  occParents: [], guardReads: [], writtenRefs: [], createKey: null, captures: false, at: AT,
};
export const LIBRARY = schemaOf(tableOf(BOOKS), tableOf(LOANS), tableOf(MEMBERS));
export const ROLES = accessOf(LIBRARIAN, MEMBER);

type Plans = Pick<Parameters<typeof planLocks>[0], "schema" | "access">;
const DUE_AT = fixedIdent("due_at");
const GUARD = { kind: "compare", path: "due_at", op: "==", rhs: { kind: "literal", value: "2026-01-01" } } as const;
const INDEX: IndexPlan = { name: fixedIdent("loans_due_at"), columns: [DUE_AT], unique: false, where: null, reason: ["declared"] };
const EXCLUSION: ExclusionPlan = { name: fixedIdent("loans_period"), keys: [fixedIdent("book_id")], range: [fixedIdent("lent_at"), DUE_AT], where: null, invariant: idOf("invariant", "one_loan") };
const COLUMN: ColumnPlan = { name: DUE_AT, field: "due_at", type: "timestamp with time zone", nullable: true, default: null, suppliedBy: "input", personal: true, hiddenBy: [idOf("rule", "loan_read")], comment: "When the book is due" };
const CALENDAR: ConstraintPlan = { name: fixedIdent("loans_due_at_calendar"), invariant: null, c: "calendar", column: DUE_AT, type: "timestamp with time zone" };

const everyTable = (fill: Partial<TablePlan>) => ({ schema, access }: Plans): Plans => ({ schema: { ...schema, tables: schema.tables.map((one) => ({ ...one, ...fill })), frameworkTables: schema.frameworkTables.map((one) => ({ ...one, ...fill })) }, access });
const everyAccess = (fill: (one: TableAccess) => TableAccess) => ({ schema, access }: Plans): Plans => ({ schema, access: { ...access, tables: access.tables.map(fill) } });
const everyRule = (fill: (rule: LoweredRule) => Partial<LoweredRule>): ((plans: Plans) => Plans) => {
  const filled = (rule: LoweredRule): LoweredRule => ({ ...rule, ...fill(rule) });
  return everyAccess((one) => ({ ...one, creates: one.creates.map(filled), writes: one.writes.map(filled), deletes: one.deletes.map(filled), transitions: one.transitions.map((move) => ({ ...move, rule: filled(move.rule) })) }));
};
const everyRead = (fill: (read: ReadVisibility) => Partial<ReadVisibility>): ((plans: Plans) => Plans) => everyAccess((one) => ({ ...one, reads: one.reads.map((read) => ({ ...read, ...fill(read) })) }));
/** The conditions of these plans with other names for their values, or with more values: only what a value is decides. */
const everyBind = (rename: (bind: Cond["bind"]) => Cond["bind"]): ((plans: Plans) => Plans) => {
  const inCond = (cond: Cond): Cond => ({ ...cond, bind: rename(cond.bind) });
  const inWhen = <T extends { readonly when: CondOrConst }>(rule: T): T => ({ ...rule, when: rule.when.c === "cond" ? { c: "cond", cond: inCond(rule.when.cond) } : rule.when });
  return everyAccess((one) => ({
    ...one, creates: one.creates.map(inWhen), writes: one.writes.map(inWhen), deletes: one.deletes.map(inWhen), transitions: one.transitions.map((move) => ({ ...move, rule: inWhen(move.rule) })),
    reads: one.reads.map((read) => ({ ...inWhen(read), filters: read.filters.map(inCond) })),
  }));
};
const namedAfter = (name: (index: number) => string) => (bind: Cond["bind"]): Cond["bind"] => Object.fromEntries(Object.values(bind).map((operand, index) => [name(index), operand]));
const NOW: Operand = { k: "now" };
/** The places of the plans that decide nothing about the locks, each with a value. A guard stands beside a condition, and not beside a rule that always or never holds. */
const FILLS: readonly ((plans: Plans) => Plans)[] = [
  everyBind(namedAfter((index) => ["id", "due_at"][index] ?? `field${String(index)}`)),
  everyBind(namedAfter((index) => ["state", "is_lent"][index] ?? `member${String(index)}`)),
  everyBind(namedAfter((index) => `actor.branch.field${String(index)}`)),
  everyBind(namedAfter((index) => `loan.book.field${String(index)}`)),
  everyBind((bind) => ({ "actor.now": NOW, before: NOW, ...bind, "loan.now": NOW, after: NOW })),
  everyRule(({ when: { c } }) => (c === "cond" ? { guard: GUARD } : {})),
  everyRule(({ when: condition }) => (condition.c === "cond" ? { guardSource: condition.cond.source } : {})),
  everyRule(() => ({ by: [LIBRARIAN.id, MEMBER.id] })),
  everyRule(() => ({ actorBound: [fixedIdent("member_id")] })),
  everyRule(() => ({ fields: [DUE_AT] })),
  everyRule(() => ({ effects: [idOf("effect", "notify")] })),
  everyRule(() => ({ index: 1 })),
  everyRead(({ when: { c } }) => (c === "cond" ? { guard: GUARD } : {})),
  everyRead(() => ({ hidden: [DUE_AT] })),
  everyAccess((one) => ({ ...one, sessionAlive: true })),
  everyAccess((one) => ({ ...one, policies: [{ name: fixedIdent("loans_member"), table: one.table, to: "authenticated", permissive: true, command: "select", using: { role: MEMBER.id, visibility: idOf("rule", "loan_read") }, fromRule: idOf("rule", "loan_read") }] })),
  everyTable({ aggregate: idOf("aggregate", "loan") }),
  everyTable({ columns: [COLUMN] }),
  everyTable({ constraints: [CALENDAR] }),
  everyTable({ indexes: [INDEX] }),
  everyTable({ exclusions: [EXCLUSION] }),
  ({ schema, access }) => ({ schema: { ...schema, sequences: [{ name: named("loans_number"), ownedBy: null, start: null }] }, access }),
  ({ schema, access }) => ({ schema, access: { ...access, closure: { [LIBRARIAN.id]: [LIBRARIAN.id, MEMBER.id], [MEMBER.id]: [MEMBER.id] } } }),
];
/** The same plans with all these places filled. */
export const filledOf = (plans: Plans, fills = FILLS): Plans => fills.reduce((before, fill) => fill(before), plans);
/** The same plans with these places as they are, each filled alone, all filled, and all but one. */
export const fillingsOf = (plans: Plans): readonly Plans[] => [plans, ...FILLS.map((fill) => fill(plans)), filledOf(plans), ...FILLS.map((left) => filledOf(plans, FILLS.filter((fill) => fill !== left)))];

const nameAt = (place: string): readonly string[] => [`${place}.schema`, `${place}.name`];
const under = (place: string, names: readonly string[]): readonly string[] => names.map((name) => `${place}.${name}`);
const [ONE, ROLE] = ["access.tables[]", "access.roles[]"];
const TABLES = ["schema.tables[]", "schema.frameworkTables[]"];
const RULES = ["creates[]", "writes[]", "deletes[]", "transitions[].rule", "reads[]"].map((name) => `${ONE}.${name}`);
const CONDITIONS = [...RULES.map((rule) => `${rule}.when.cond`), `${ONE}.reads[].filters[]`];
/** Every place of the input that may be looked at, by what it is for. `[]` is any entry of a list, `*` any name of a condition, and an operand inside another stands where the outer one does. */
const PLACES = {
  /** Only the way to other places. The lengths of the lists are varied by the test of three entries. */
  way: [
    "schema", "schema.tables", "schema.frameworkTables", ...TABLES.flatMap((table) => under(table, ["name", "foreignKeys", "foreignKeys[].refuseErased"])),
    "access", "access.tables", "access.roles", ...under(ONE, ["table", "creates", "writes", "deletes", "transitions", "transitions[].rule", "reads", "reads[].filters"]), ...RULES.flatMap((rule) => under(rule, ["when", "when.cond"])),
    ...under(ROLE, ["ground", "ground.actorTable", "ground.claim", "ground.claim.actorTable", "gates", "gates[].actorTable"]), "write", "write.table",
  ],
  /** The value decides: the tests give every value that differs. */
  value: [
    ...TABLES.flatMap((table) => [...nameAt(`${table}.name`), ...under(table, ["origin", "appendOnly", "foreignKeys[].refuseErased.freezesPersonal"])]),
    ...nameAt(`${ONE}.table`), ...RULES.map((rule) => `${rule}.when.c`), ...CONDITIONS.flatMap((condition) => under(condition, ["bind.*.k", "bind.*.row", "bind.*.onAbsent"])),
    `${ROLE}.ground.g`, ...["ground.actorTable", "ground.claim.actorTable", "gates[].actorTable"].flatMap((name) => nameAt(`${ROLE}.${name}`)),
    ...under("write", ["kind", "captures", "target.k"]), ...nameAt("write.table"), ...nameAt("write.actorTable"),
  ],
  /** Only whether something is there decides. A look at what it is, is refused. */
  presence: [...TABLES.map((table) => `${table}.triggers`), ...under("write", ["target", "actorTable", "occParents", "guardReads", "writtenRefs", "createKey"])],
  /** The names decide nothing, and cannot be hidden from who reads the values: `fillingsOf` changes them and their number. */
  names: CONDITIONS.flatMap((condition) => under(condition, ["bind", "bind.*"])),
  /** Written into what is said, and nothing else: every answer is asked for with other values too. */
  copied: ["write.fn", "write.at"],
} as const;
const MAY_DECIDE: ReadonlySet<string> = new Set(Object.values(PLACES).flat());
/** What a function answers when it may look at these places of its input alone. A look at any other place, or at which names there are, throws and says the place, also when the function catches the error. The names of the values of a condition are the exception: `fillingsOf` varies them. The answer may be read in full. */
export const lookingOnlyWhereItMay = <I extends object, O>(run: (input: I) => O, input: I): O => {
  let isRunning = true;
  const refused: Error[] = [];
  const look = (place: string): void => {
    if (!isRunning || MAY_DECIDE.has(place)) return;
    const error = new Error(`The locks do not depend on ${place}.`);
    refused.push(error);
    throw error;
  };
  const watched = <T extends object>(whole: T, at: string): T => {
    const placeOf = (key: string | symbol): string => (at.endsWith(".bind") ? `${at}.*` : `${at}${at === "" ? "" : "."}${String(key)}`).replaceAll(/(?:\.onAbsent)+/gu, ".onAbsent").replace(/\.onAbsent\./u, ".");
    const isList = Array.isArray(whole);
    return new Proxy(whole, {
      get: (target, key, receiver) => {
        const value: unknown = Reflect.get(target, key, receiver);
        if (!isList) look(placeOf(key));
        return typeof value === "object" && value !== null ? watched(value, isList ? `${at}[]` : placeOf(key)) : value;
      },
      has: (target, key) => {
        if (!isList) look(placeOf(key));
        return Reflect.has(target, key);
      },
      getOwnPropertyDescriptor: (target, key) => {
        const found = Reflect.getOwnPropertyDescriptor(target, key);
        if (!isList) look(placeOf(key));
        const value: unknown = found?.value;
        return found !== undefined && typeof value === "object" && value !== null ? { ...found, value: watched(value, isList ? `${at}[]` : placeOf(key)) } : found;
      },
      ownKeys: (target) => {
        if (!isList && !at.endsWith(".bind")) look(`the names in ${at}`);
        return Reflect.ownKeys(target);
      },
    });
  };
  const answered = (): O => {
    try {
      return run(watched(input, ""));
    } catch (error) {
      throw refused[0] ?? error;
    }
  };
  const answer = answered();
  isRunning = false;
  if (refused[0] !== undefined) throw refused[0];
  return answer;
};
