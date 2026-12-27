import { describe, expect, it } from "vitest";
import { FRAMEWORK_DETAIL_WORDS, readRefusal, refusalDetail, REFUSAL_KINDS, REFUSALS, STAGE_KIND, triggerRefusalPrefix } from "@kaninabe/contract/plan";
import type { DbFailure } from "@kaninabe/runtime/ports";
import { classifyDbFailure, commitOfDbError } from "@kaninabe/runtime/refusal";

// packages/runtime/SPEC.md, entry point ./refusal.

const EVENT = "loan.return_item";
const set = {
  invariantMessages: [
    { match: "loans_one_open", invariant: "INV-LOAN-001" },
    { match: "loans_one_open_per_item", invariant: "INV-LOAN-002" },
    { match: "loans_due", invariant: "INV-LOAN-003" },
    { match: "loans_due_check", invariant: "INV-LOAN-003" },
    { match: "loans_edge", invariant: "INV-LOAN-009" },
    { match: "", invariant: "INV-LOAN-004" },
  ],
};
const read = (sqlstate: string, message: string, detail: string | null = null, hint: string | null = null) => {
  const failure: DbFailure = { sqlstate, message, detail, hint };
  return classifyDbFailure(failure, set, EVENT);
};

describe("a refusal of the operation", () => {
  it("RT-061 gives the kind, the stage and the word", () => {
    expect([
      read("UC403", `usecase_forbidden:${EVENT}`, refusalDetail("role", null)),
      read("UC409", `usecase_conflict:${EVENT}`, refusalDetail("premise", "stale")),
      read("UC412", `usecase_guard:${EVENT}`, refusalDetail("guard", "guard_unsatisfied")),
    ]).toStrictEqual([
      { kind: "forbidden", stage: "role", word: null },
      { kind: "conflict", stage: "premise", word: "stale" },
      { kind: "guard", stage: "guard", word: "guard_unsatisfied" },
    ]);
  });

  it("RT-061 every refusal that the contract reads is read, for every operation and with every hint", () => {
    const words = [null, "borrowed_out", "stale", "target_missing", "guard_unsatisfied", ...Object.keys(FRAMEWORK_DETAIL_WORDS), ...REFUSAL_KINDS.flatMap((kind) => REFUSALS[kind].engineReasons)];
    const details = Object.keys(STAGE_KIND).flatMap((stage) => words.map((word) => JSON.stringify({ stage, word })));
    const all = REFUSAL_KINDS.flatMap((kind) => details.map((detail) => ({ kind, detail, refusal: readRefusal(REFUSALS[kind].code, detail) })));
    expect(new Set(all.map(({ refusal }) => refusal?.stage))).toStrictEqual(new Set([undefined, ...Object.keys(STAGE_KIND)]));
    for (const event of [EVENT, "Loan-2.返す", "x"]) for (const hint of [null, "", "2026-01-01T00:00:00Z"]) for (const { kind, detail, refusal } of all) {
      const failure = { sqlstate: REFUSALS[kind].code, message: `${REFUSALS[kind].prefix}${event}`, detail, hint };
      expect(classifyDbFailure(failure, set, event), `${event} ${kind} ${detail}`).toStrictEqual(refusal);
    }
  });

  it("RT-061 control: another stage and another word give another answer", () => {
    expect(read("UC409", `usecase_conflict:${EVENT}`, refusalDetail("state", "invalid_from"))).toStrictEqual({ kind: "conflict", stage: "state", word: "invalid_from" });
  });

  const others: readonly (readonly [string, string, string, string | null])[] = [
    ["another operation", "UC403", "usecase_forbidden:loan.return", refusalDetail("role", null)],
    ["an operation whose name starts the same", "UC403", `usecase_forbidden:${EVENT}s`, refusalDetail("role", null)],
    ["the operation in another case", "UC403", `usecase_forbidden:${EVENT.toUpperCase()}`, refusalDetail("role", null)],
    ["words before it", "UC403", `x usecase_forbidden:${EVENT}`, refusalDetail("role", null)],
    ["a space behind it", "UC403", `usecase_forbidden:${EVENT} `, refusalDetail("role", null)],
    ["the prefix of another kind", "UC403", `usecase_guard:${EVENT}`, refusalDetail("role", null)],
    ["the operation without the prefix", "UC403", EVENT, refusalDetail("role", null)],
    ["no detail", "UC403", `usecase_forbidden:${EVENT}`, null],
    ["a detail that is no refusal", "UC403", `usecase_forbidden:${EVENT}`, "{}"],
    ["the stage of another kind", "UC403", `usecase_forbidden:${EVENT}`, refusalDetail("premise", "stale")],
    ["a word of another stage", "UC409", `usecase_conflict:${EVENT}`, refusalDetail("premise", "invalid_from")],
    ["the name of a constraint", "UC409", 'violates "loans_one_open"', null],
  ];
  it.each(others)("RT-062 a code of a refusal with %s is no refusal", (_title, sqlstate, message, detail) => {
    expect(read(sqlstate, message, detail)).toBeUndefined();
  });

  it("RT-062 only the message and the detail that the framework writes are a refusal", () => {
    for (const [title, sqlstate, message, detail] of others) expect(read(sqlstate, message, detail), title).toBeUndefined();
  });

  it("RT-062 control: another code with the message of a refusal is none", () => {
    expect(read("P0001", `usecase_forbidden:${EVENT}`, refusalDetail("role", null))).toBeUndefined();
    expect(read("UC403", `usecase_forbidden:${EVENT}`, refusalDetail("role", null))).toBeDefined();
  });
});

describe("a broken invariant", () => {
  const edge = `${triggerRefusalPrefix("loans_edge", "INV-LOAN-009")}3`;
  const unknown = `${triggerRefusalPrefix("loans_edge", "INV-OTHER-001")}3`;

  it("RT-063 the detail of a trigger gives the invariant, the trigger and the count", () => {
    for (const count of [0, 1, 3, 12]) expect(read("23514", "too many", `${triggerRefusalPrefix("loans_edge", "INV-LOAN-009")}${count}`, "a hint")).toStrictEqual({ kind: "invariant", invariant: "INV-LOAN-009", edge: { trigger: "loans_edge", count } });
  });

  it("RT-063 the detail of an invariant that the plan does not know is not read", () => {
    expect(read("23514", "too many", unknown)).toBeUndefined();
    expect(read("23514", 'violates "loans_due"', unknown)).toStrictEqual({ kind: "invariant", invariant: "INV-LOAN-003" });
  });

  it("RT-063 the detail comes before a name in the message", () => {
    expect(read("23514", 'violates "loans_due"', edge)).toStrictEqual({ kind: "invariant", invariant: "INV-LOAN-009", edge: { trigger: "loans_edge", count: 3 } });
  });

  it("RT-063 control: under another code, or in another form, the detail is not read", () => {
    expect([read("23505", "too many", edge), read("P0001", "too many", edge), read("22023", "too many", edge), read("23514", "too many", `${edge}x`)]).toStrictEqual([undefined, undefined, undefined, undefined]);
  });

  it("RT-064 the name of a constraint gives its invariant, whatever the language and the quotes of the server", () => {
    const messages = ['duplicate key value violates unique constraint "loans_one_open"', "llave duplicada viola restricción de unicidad «loans_one_open»", "一意性制約loans_one_open", "loans_one_open"];
    expect(messages.map((message) => read("23505", message))).toStrictEqual([
      { kind: "invariant", invariant: "INV-LOAN-001" },
      { kind: "invariant", invariant: "INV-LOAN-001" },
      undefined,
      { kind: "invariant", invariant: "INV-LOAN-001" },
    ]);
    expect(read("23P01", 'conflicting key value violates exclusion constraint "loans_one_open_per_item"')).toStrictEqual({ kind: "invariant", invariant: "INV-LOAN-002" });
    expect(read("23514", 'violates check constraint "loans_due_check"', "Failing row contains (1).")).toStrictEqual({ kind: "invariant", invariant: "INV-LOAN-003" });
  });

  it("RT-064 any sign that is no part of a name may stand around it, and a name may hold any sign", () => {
    for (const sign of ["", " ", "\t", "\n", '"', "'", "`", "«", "»", "“", "”", "„", "「", "」", ".", ",", ":", ";", "(", ")", "[", "]", "/", "=", "。"]) {
      for (const message of [`x ${sign}loans_one_open`, `loans_one_open${sign}`, `x ${sign}loans_one_open${sign} x`]) expect(read("23505", message, null, "a hint"), JSON.stringify(message)).toStrictEqual({ kind: "invariant", invariant: "INV-LOAN-001" });
    }
    for (const match of ["Loans One", "貸出_1 件", "loans$open", "loans-open"]) expect(classifyDbFailure({ sqlstate: "23505", message: `violates "${match}"`, detail: null, hint: null }, { invariantMessages: [{ match, invariant: "INV-LOAN-001" }] }, EVENT), match).toBeDefined();
  });

  it("RT-064 a sign of a name before or behind it makes it another name", () => {
    for (const sign of ["_", "-", "$", "0", "a", "A", "é", "\u0301", "\u{1d41a}", "件"]) for (const message of [`${sign}loans_one_open`, `loans_one_open${sign}`]) expect(read("23505", `violates "${message}"`), message).toBeUndefined();
  });

  it("RT-064 every code of the class that names a constraint is read", () => {
    for (const sqlstate of ["23000", "23001", "23503", "23505", "23514", "23P01"]) expect(read(sqlstate, 'violates "loans_one_open"'), sqlstate).toStrictEqual({ kind: "invariant", invariant: "INV-LOAN-001" });
  });

  it("RT-064 a longer name, two invariants or no name is no invariant", () => {
    const messages = ["LOANS_ONE_OPEN", "loans_one_open_2", "x_loans_one_open", "loans_one_open-old", "loans_one_opené", "loans_one_open$", "loans_one_open2", "loans_one_open\u0301", "loans_one_open\u{1d41a}", "loans_one", "loans_one_open loans_due", ""];
    for (const message of messages) expect(read("23505", `violates "${message}"`), message).toBeUndefined();
  });

  it("RT-064 the name counts when it stands on its own later in the message", () => {
    expect(read("23505", 'old_loans_one_open and "loans_one_open"')).toStrictEqual({ kind: "invariant", invariant: "INV-LOAN-001" });
    expect(read("23505", '"loans_one_open" of "loans_one_open_log"')).toStrictEqual({ kind: "invariant", invariant: "INV-LOAN-001" });
    expect(read("23505", '"loans_due" of "loans_due_check"')).toStrictEqual({ kind: "invariant", invariant: "INV-LOAN-003" });
  });

  it("RT-064 a name is compared as a text, not read as a pattern", () => {
    const dotted = { invariantMessages: [{ match: "loans.open", invariant: "INV-LOAN-001" }] };
    const given = (name: string) => classifyDbFailure({ sqlstate: "23505", message: `violates "${name}"`, detail: null, hint: null }, dotted, EVENT);
    expect([given("loans.open"), given("loans_open")]).toStrictEqual([{ kind: "invariant", invariant: "INV-LOAN-001" }, undefined]);
  });

  it("RT-064 the detail and the hint, which hold values of people, name no invariant", () => {
    expect(read("23505", "duplicate key value", "Key (note)=(loans_one_open) already exists.", "loans_one_open")).toBeUndefined();
  });

  it("RT-064 the name of a column that must not be null names no invariant", () => {
    expect(read("23502", 'null value in column "loans_due" violates not-null constraint')).toBeUndefined();
  });

  it("RT-064 control: the name under a code of another class is no invariant", () => {
    for (const sqlstate of ["P0001", "42P01", "22P02", "UC500", "", "23", "23505 ", "235055"]) expect(read(sqlstate, 'violates "loans_one_open"'), sqlstate).toBeUndefined();
  });
});

describe("a database that is not set up for the framework", () => {
  it("RT-065 the code with exactly the operation as the message is a wrong setting", () => {
    expect(read("UC500", EVENT)).toStrictEqual({ kind: "misconfigured" });
    expect(read("UC500", EVENT, "anything", "anything")).toStrictEqual({ kind: "misconfigured" });
  });

  it("RT-065 control: with another message, or under another code, it is not", () => {
    for (const message of ["", EVENT.toUpperCase(), "loan.return", `${EVENT} `, ` ${EVENT}`, `usecase_forbidden:${EVENT}`, 'violates "loans_one_open"']) expect(read("UC500", message), message).toBeUndefined();
    expect(read("P0001", EVENT)).toBeUndefined();
  });
});

describe("commitOfDbError", () => {
  it("RT-066 an error after which the transaction is surely undone is `not_committed`", () => {
    const undone = ["22001", "2201E", "22P02", "23505", "23514", "23P01", "42501", "42P01", "P0001", "40001", "40P01", "55P03", "UC403", "UC409", "UC412", "UC500"];
    expect(undone.filter((sqlstate) => commitOfDbError(sqlstate) !== "not_committed")).toStrictEqual([]);
  });

  it("RT-066 the answer does not depend on how the failure is classified", () => {
    expect([read("UC500", EVENT), read("UC500", "another message"), commitOfDbError("UC500")]).toStrictEqual([{ kind: "misconfigured" }, undefined, "not_committed"]);
  });

  it("RT-066 control: a code beside one of them is not taken", () => {
    expect(["24000", "40002", "55006", "P0002", "UC410"].filter((sqlstate) => commitOfDbError(sqlstate) !== "unknown")).toStrictEqual([]);
  });

  it("RT-067 every other error is `unknown`", () => {
    const unsure = [
      ...["08000", "08003", "08006", "08007", "53100", "53300", "57014", "57P01", "57P02", "57P03", "58000", "58030", "XX000", "XX001"],
      ...["00000", "01000", "02000", "25006", "40000", "40002", "40003", "55000", "55006", "P0002", "UC404", "UC501"],
    ];
    expect(unsure.filter((sqlstate) => commitOfDbError(sqlstate) !== "unknown")).toStrictEqual([]);
  });

  it("RT-067 over every class and every near code, the ones that are `not_committed` are the three classes and the listed codes", () => {
    const signs = [..."0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
    const listed = ["P0001", "40001", "40P01", "55P03", "UC403", "UC409", "UC412", "UC500"];
    const byClass = signs.flatMap((a) => signs.flatMap((b) => ["000", "001", "003", "006", "01E", "P01", "P02", "P03", "P05"].map((rest) => a + b + rest)));
    const near = listed.flatMap((code) => [...code].flatMap((_, at) => signs.map((sign) => code.slice(0, at) + sign + code.slice(at + 1))));
    const all = [...new Set([...byClass, ...near, "PGRST"])];
    const expected = all.filter((code) => ["22", "23", "42"].includes(code.slice(0, 2)) || listed.includes(code));
    expect(all.length).toBeGreaterThan(10_000);
    expect(all.filter((code) => commitOfDbError(code) === "not_committed")).toStrictEqual(expected);
  });

  it("RT-067 control: what is no SQLSTATE is `unknown`, also when it starts like one", () => {
    const malformed = ["", "23", "2350", "235055", "23505 ", " 23505", "23505\n", "23p01", "p0001", "23-05", "PGRST116"];
    expect(malformed.filter((sqlstate) => commitOfDbError(sqlstate) !== "unknown")).toStrictEqual([]);
    expect(commitOfDbError("23505")).toBe("not_committed");
  });
});
