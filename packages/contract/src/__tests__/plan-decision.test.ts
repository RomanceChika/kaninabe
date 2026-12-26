import { describe, expect, it } from "vitest";
import { CONSTRAINT_VIOLATION, FRAMEWORK_DETAIL_WORDS, REFUSALS, SHAPE_ORDER, STAGE_KIND, refusalKindOfCode, refusalKindOfReason } from "@kaninabe/contract/plan";

// D-01a, arch/v3/interfaces.md 4.1 and 4.3: the one table of decision stages (CT-101) and the refusal decision table (R64).
// The expected rows are written out from the book; a wrong order or a wrong kind in `contract` differs from them.

const TRANSITION = ["premise", "state", "role", "guard", "race", "post"] as const;

describe("CT-101 decision stages", () => {
  it("CT-101 has the stages of the four shapes in the order of the book", () => {
    expect(SHAPE_ORDER).toStrictEqual({
      transition: ["role", "premise", "state", "guard", "race", "post"],
      update: ["role", "premise", "guard", "race", "post"],
      delete: ["role", "premise", "guard", "race", "post"],
      create: ["role", "resend", "guard", "post"],
    });
  });

  it("CT-101 decides a transition by role first, then premise, state and guard", () => {
    const at = (stage: (typeof TRANSITION)[number]): number => SHAPE_ORDER.transition.indexOf(stage);
    const order = [at("role"), at("premise"), at("state"), at("guard")];
    expect(order).not.toContain(-1);
    expect(order).toStrictEqual([...order].sort((a, b) => a - b));
  });

  it("CT-101 is not the order with state before role, nor the order with the premise before the role", () => {
    expect(SHAPE_ORDER.transition).not.toStrictEqual(["premise", "state", "role", "guard", "race", "post"]);
    expect(SHAPE_ORDER.transition).not.toStrictEqual(["premise", "role", "state", "guard", "race", "post"]);
  });

  it("CT-101 control: with state and role swapped in the table, the order role, state, guard no longer holds", () => {
    const ordered = (stages: readonly string[]): boolean => stages.indexOf("role") < stages.indexOf("state") && stages.indexOf("state") < stages.indexOf("guard");
    const swapped = SHAPE_ORDER.transition.map((stage) => (stage === "state" ? "role" : stage === "role" ? "state" : stage));
    expect(ordered(SHAPE_ORDER.transition)).toBe(true);
    expect(ordered(swapped)).toBe(false);
  });
});

// Table 4.3, the rows that are decided at a stage. `reasons` are the engine reasons that the row names.
// The comparison runs from the rows to the values: a word of 4.1 with no row (append_full) is compared with the 4.1 value (CT-103).
// Which detail word a stage may carry is the reader's part (CT-130).
const rows = [
  { situation: "the actor may not see the target", stage: "role", kind: "forbidden", code: "UC403", prefix: "usecase_forbidden:", reasons: [] },
  { situation: "no target, asked by one who may see it", stage: "premise", kind: "conflict", code: "UC409", prefix: "usecase_conflict:", reasons: [] },
  { situation: "wrong state", stage: "state", kind: "conflict", code: "UC409", prefix: "usecase_conflict:", reasons: ["invalid_from", "unknown_event"] },
  { situation: "missing role", stage: "role", kind: "forbidden", code: "UC403", prefix: "usecase_forbidden:", reasons: ["role_forbidden"] },
  { situation: "tenant mismatch", stage: "role", kind: "forbidden", code: "UC403", prefix: "usecase_forbidden:", reasons: [] },
  { situation: "guard false", stage: "guard", kind: "guard", code: "UC412", prefix: "usecase_guard:", reasons: ["guard_unsatisfied", "guard_unknown"] },
  { situation: "stale version seen before the write", stage: "premise", kind: "conflict", code: "UC409", prefix: "usecase_conflict:", reasons: [] },
  { situation: "stale version, the write matches zero rows", stage: "race", kind: "conflict", code: "UC409", prefix: "usecase_conflict:", reasons: [] },
] as const;

describe("CT-111 stage kinds and the refusal decision table (R64)", () => {
  it("CT-111 gives each stage its refusal kind", () => {
    expect(STAGE_KIND).toStrictEqual({ premise: "conflict", state: "conflict", role: "forbidden", resend: "conflict", guard: "guard", race: "conflict", post: "conflict" });
  });

  it("CT-111 every row of the table that is decided at a stage agrees with the values", () => {
    const values = rows.map(({ stage }) => ({ kind: STAGE_KIND[stage], code: REFUSALS[STAGE_KIND[stage]].code, prefix: REFUSALS[STAGE_KIND[stage]].prefix }));
    expect(values).toStrictEqual(rows.map(({ kind, code, prefix }) => ({ kind, code, prefix })));
  });

  it.each(rows)("CT-111 $situation: decided at $stage as $kind, $code $prefix", ({ stage, kind, code, prefix, reasons }) => {
    expect(STAGE_KIND[stage]).toBe(kind);
    expect(REFUSALS[kind].code).toBe(code);
    expect(REFUSALS[kind].prefix).toBe(prefix);
    expect(reasons.map((reason) => refusalKindOfReason(reason))).toStrictEqual(reasons.map(() => kind));
    expect(Object.values(SHAPE_ORDER).some((stages) => stages.some((s) => s === stage))).toBe(true);
  });

  // The duplicate key on create with a resend of the same key: the detail word gives the kind, not the stage.
  it.each([
    { word: "resend_already_saved", kind: "conflict", code: "UC409", prefix: "usecase_conflict:" },
    { word: "resend_input_mismatch", kind: "guard", code: "UC412", prefix: "usecase_guard:" },
    { word: "resend_expired", kind: "guard", code: "UC412", prefix: "usecase_guard:" },
    { word: "resend_target_deleted", kind: "guard", code: "UC412", prefix: "usecase_guard:" },
  ] as const)("CT-111 resend with the word $word: $kind, $code", ({ word, kind, code, prefix }) => {
    expect(SHAPE_ORDER.create).toContain("resend");
    expect(FRAMEWORK_DETAIL_WORDS[word].kind).toBe(kind);
    expect(REFUSALS[kind].code).toBe(code);
    expect(REFUSALS[kind].prefix).toBe(prefix);
  });

  it("CT-111 declared uniqueness or exclusion violated: decided at post as conflict", () => {
    expect(STAGE_KIND.post).toBe("conflict");
    expect(Object.values(SHAPE_ORDER).every((stages) => stages.at(-1) === "post")).toBe(true);
  });

  // These two rows of 4.3 are not refusals: they have no stage, kind, code or prefix, so no value of `contract` is compared with them.
  // What can be said is that no word of theirs is a code of a refusal kind.
  it.each([
    { situation: "input invalid", words: ["invalid_input", CONSTRAINT_VIOLATION] },
    { situation: "system failure", words: ["temporarily_unavailable", "40001"] },
  ])("CT-111 $situation: no refusal kind, nothing to compare", ({ words }) => {
    expect(words.map((word) => refusalKindOfCode(word))).toStrictEqual(words.map(() => undefined));
  });

  it("CT-111 control: a row whose stage is moved from role to guard no longer agrees with its kind", () => {
    const agrees = (row: { stage: keyof typeof STAGE_KIND; kind: string }): boolean => STAGE_KIND[row.stage] === row.kind;
    expect(agrees({ stage: "role", kind: "forbidden" })).toBe(true);
    expect(agrees({ stage: "guard", kind: "forbidden" })).toBe(false);
  });
});
