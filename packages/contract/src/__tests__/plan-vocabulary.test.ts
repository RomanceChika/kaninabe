import { describe, expect, it } from "vitest";
import {
  CONSTRAINT_VIOLATION,
  DETAIL_WORD_SHAPE,
  FRAMEWORK_DETAIL_WORDS,
  MISCONFIGURED_CODE,
  OP_ID_SHAPE,
  PARAMS,
  PLAN_VERSION,
  REFUSALS,
  REFUSAL_KINDS,
  RETRY_HINT,
  SESSION_SETTINGS,
  SYSTEM_ROLE,
  refusalKindOfCode,
  refusalKindOfReason,
  triggerRefusalPrefix,
} from "@kaninabe/contract/plan";

// D-01a, arch/v3/interfaces.md 4.1 `./plan`: the plan version and the one vocabulary of `contract` (CT-103, the contract side only). Every value is copied from the book.

describe("CT-110 plan version", () => {
  it("CT-110 is 2", () => {
    expect(PLAN_VERSION).toBe(2);
  });

  it("CT-110 control: a plan of the next version does not carry this version", () => {
    const current = (version: number): boolean => version === PLAN_VERSION;
    expect(current(2)).toBe(true);
    expect(current(3)).toBe(false);
  });
});

describe("CT-103 refusal vocabulary", () => {
  it("CT-103 has the three refusal kinds", () => {
    expect(REFUSAL_KINDS).toStrictEqual(["forbidden", "guard", "conflict"]);
  });

  it("CT-103 has a code, a prefix and the engine reasons for each kind", () => {
    expect(REFUSALS).toStrictEqual({
      forbidden: { code: "UC403", prefix: "usecase_forbidden:", engineReasons: ["role_forbidden"] },
      guard: { code: "UC412", prefix: "usecase_guard:", engineReasons: ["guard_unsatisfied", "guard_unknown"] },
      conflict: { code: "UC409", prefix: "usecase_conflict:", engineReasons: ["invalid_from", "unknown_event"] },
    });
  });

  it("CT-103 has the detail words with their kinds, and only append_full is raised by a trigger", () => {
    expect(FRAMEWORK_DETAIL_WORDS).toStrictEqual({
      resend_input_mismatch: { kind: "guard" },
      resend_already_saved: { kind: "conflict" },
      resend_expired: { kind: "guard" },
      resend_target_deleted: { kind: "guard" },
      append_full: { kind: "guard", raisedBy: "trigger" },
    });
  });

  it("CT-103 control: a code or a word with one character changed is not in the vocabulary", () => {
    const codes: string[] = Object.values(REFUSALS).map((row) => row.code);
    expect(codes).toContain("UC409");
    expect(codes).not.toContain("UC408");
    expect(Object.hasOwn(FRAMEWORK_DETAIL_WORDS, "resend_expired")).toBe(true);
    expect(Object.hasOwn(FRAMEWORK_DETAIL_WORDS, "resend_expire")).toBe(false);
  });
});

describe("CT-112 kind of an engine reason", () => {
  const reasons = [
    ["role_forbidden", "forbidden"],
    ["guard_unsatisfied", "guard"],
    ["guard_unknown", "guard"],
    ["invalid_from", "conflict"],
    ["unknown_event", "conflict"],
  ] as const;

  it("CT-112 gives the kind that lists the reason", () => {
    expect(reasons.map(([reason]) => refusalKindOfReason(reason))).toStrictEqual(reasons.map(([, kind]) => kind));
  });

  it.each(reasons)("CT-112 maps the engine reason %s to the kind %s, which lists it", (reason, kind) => {
    expect(refusalKindOfReason(reason)).toBe(kind);
    expect(REFUSALS[kind].engineReasons).toContain(reason);
  });

  it("CT-112 lists no engine reason outside the rows above", () => {
    const listed = [REFUSALS.forbidden, REFUSALS.guard, REFUSALS.conflict].flatMap((row) => [...row.engineReasons]);
    expect(listed.sort()).toStrictEqual(reasons.map(([reason]) => reason).sort());
  });

  it.each(["conflict", "", "toString"])("CT-112 throws for %j, a reason that no kind lists", (reason) => {
    // outside the type: a caller without types, or a runtime newer than this package
    expect(() => Reflect.apply(refusalKindOfReason, undefined, [reason])).toThrow();
  });

  it("CT-112 control: a listed reason does not throw", () => {
    expect(() => refusalKindOfReason("invalid_from")).not.toThrow();
  });

  it("CT-112 control: another reason gives another kind", () => {
    expect(refusalKindOfReason("invalid_from")).toBe("conflict");
    expect(refusalKindOfReason("role_forbidden")).toBe("forbidden");
  });
});

describe("CT-113 kind of a code", () => {
  it("CT-113 gives the kind of each code of REFUSALS, and undefined for another text", () => {
    expect(["UC403", "UC412", "UC409", "UC400"].map((code) => refusalKindOfCode(code))).toStrictEqual(["forbidden", "guard", "conflict", undefined]);
  });

  it.each([
    ["UC403", "forbidden"],
    ["UC412", "guard"],
    ["UC409", "conflict"],
  ])("CT-113 maps the code %s to the kind %s", (code, kind) => {
    expect(refusalKindOfCode(code)).toBe(kind);
  });

  it.each(["", "UC400", "uc403", "UC403 ", "usecase_forbidden:", "23505", "23P01", "40001", "check_violation", "toString"])("CT-113 gives undefined for the unknown code %j", (code) => {
    expect(refusalKindOfCode(code)).toBeUndefined();
  });

  it("CT-113 gives undefined for the code of a wrong setting: it is no refusal of the domain", () => {
    expect(refusalKindOfCode(MISCONFIGURED_CODE)).toBeUndefined();
  });

  it("CT-113 control: one changed digit of a known code gives undefined", () => {
    expect(refusalKindOfCode("UC403")).toBe("forbidden");
    expect(refusalKindOfCode("UC404")).toBeUndefined();
  });
});

describe("CT-114 shapes of a detail word and of an operation id", () => {
  it("CT-114 has the shape of a detail word", () => {
    expect([DETAIL_WORD_SHAPE.source, DETAIL_WORD_SHAPE.flags]).toStrictEqual(["^[a-z][a-z0-9_]*$", "u"]);
  });

  it("CT-114 has the shape of an operation id", () => {
    expect([OP_ID_SHAPE.source, OP_ID_SHAPE.flags]).toStrictEqual(["^\\S+$", "u"]);
  });

  it("CT-114 control: a capital letter breaks a detail word, a space breaks an operation id", () => {
    expect([DETAIL_WORD_SHAPE.test("append_full"), DETAIL_WORD_SHAPE.test("Append_full")]).toStrictEqual([true, false]);
    expect([OP_ID_SHAPE.test("loan.lend"), OP_ID_SHAPE.test("loan lend")]).toStrictEqual([true, false]);
  });
});

describe("CT-115 framework words", () => {
  it("CT-115 has the word of a constraint violation", () => {
    expect(CONSTRAINT_VIOLATION).toBe("check_violation");
  });

  it("CT-115 has the code of a wrong setting, in the shape of a SQLSTATE", () => {
    const shape = /^[0-9A-Z]{5}$/u;
    expect(MISCONFIGURED_CODE).toBe("UC500");
    expect([shape.test(MISCONFIGURED_CODE), shape.test("uc500")]).toStrictEqual([true, false]);
  });

  it("CT-115 has the format of the retry hint", () => {
    expect(RETRY_HINT).toStrictEqual({ sqlFormat: 'YYYY-MM-DD"T"HH24:MI:SS"Z"' });
  });

  it("CT-115 has the names of the parameters", () => {
    expect(PARAMS).toStrictEqual({
      prefix: "p_",
      id: "p_id",
      actorId: "p_actor_id",
      expected: "p_expected",
      input: "p_input",
      onBehalfOf: "p_on_behalf_of",
    });
  });

  it("CT-115 has the session setting and the system role", () => {
    expect(SESSION_SETTINGS).toStrictEqual({ resentId: "st.resent_id" });
    expect(SYSTEM_ROLE).toBe("system");
  });

  it("CT-115 control: every parameter name starts with the prefix, and a name without it does not", () => {
    const prefixed = (name: string): boolean => name.startsWith(PARAMS.prefix);
    expect(Object.values(PARAMS).every(prefixed)).toBe(true);
    expect(prefixed("actor_id")).toBe(false);
  });
});

describe("CT-116 prefix of a trigger refusal", () => {
  it("CT-116 builds the prefix of a trigger refusal from the trigger and then the invariant id", () => {
    expect(triggerRefusalPrefix("loan_limit_trigger", "INV-LOAN-001")).toBe("loan_limit_trigger: INV-LOAN-001: ");
    expect(triggerRefusalPrefix("a", "b")).not.toBe("b: a: ");
  });

  it("CT-116 control: another invariant id gives another prefix", () => {
    expect(triggerRefusalPrefix("loan_limit_trigger", "INV-LOAN-002")).toBe("loan_limit_trigger: INV-LOAN-002: ");
  });
});
