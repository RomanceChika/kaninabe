import { describe, expect, it } from "vitest";
import { KINDS } from "../input.ts";
import { CAUSES, answerParts, readRecord, recordSchema } from "../record.ts";
import { FINDING, H, OLD_BRIEF, answerLink, basisA, briefA, briefB, diffA, fullA, fullB, intentB, linkA, linkB, planA, rd, rec } from "./support.ts";
import type { Raw } from "./support.ts";

const REPO_FOR_TEST = "owner/name";
const ok = (value: unknown): boolean => recordSchema.safeParse(value).success;
const withRound = (round: Raw): Raw => rec([round]);
const everyScope: Raw[] = [
  briefA(), briefB(OLD_BRIEF, FINDING), rd("brief", "reviewer-b", { brief: OLD_BRIEF, answer: answerLink(5, "issues") }),
  planA(), { ...planA(undefined, FINDING), at: ["done_when[0].check"] },
  rd("question", "implementer", { brief: OLD_BRIEF }, { "brief-gap": 1 }),
  basisA(H(1)), diffA(H(2), H(1), { "implementation-defect": 2 }), fullA(H(2)), fullB(H(2), 10), intentB(H(2), 11),
];

describe("the record (brief S0-2b1, 4.1)", () => {
  it("accepts a record with every scope, and an empty list of rounds", () => {
    expect(ok(rec(everyScope))).toBe(true);
    expect(ok(rec([]))).toBe(true);
  });

  it("has the 11 causes in the order of the brief", () => {
    expect(CAUSES).toEqual([
      "withdrawn", "external", "rule-changed", "rule-undecided", "design-error", "failure-path", "brief-gap", "process", "test-gap",
      "implementation-defect", "code-rule",
    ]);
  });

  it("takes its kinds from the one list of input.ts, and unit and place are optional", () => {
    for (const kind of KINDS) expect(ok(rec([], { kind }))).toBe(true);
    expect(ok(rec([], { kind: "feature" }))).toBe(false);
    expect(ok(rec([], { unit: undefined, place: undefined }))).toBe(true);
    expect(ok(rec([], { place: "tools/gate" }))).toBe(true);
    expect(ok(rec([], { place: "" }))).toBe(false);
  });

  it("accepts cast as a name of the form [a-z0-9]+, and leaves an absent key absent (ST-32, 4.1)", () => {
    for (const cast of ["default", "a1", "second"]) expect(ok(rec([], { cast }))).toBe(true);
    expect(ok(rec([]))).toBe(true);
    const parsed = recordSchema.parse(rec([]));
    expect("cast" in parsed).toBe(false);
    expect(recordSchema.parse(rec([], { cast: "a1" })).cast).toBe("a1");
  });

  it("accepts cast as a per-role naming of four actors, in the order of the roles, and reads it as one string (ST-107)", () => {
    const named = "planner=a,implementer=b-c,reviewer-a=d1,reviewer-b=a";
    expect(ok(rec([], { cast: named }))).toBe(true);
    expect(recordSchema.parse(rec([], { cast: named })).cast).toBe(named);
  });

  it.each([
    ["a naming that leaves the planner out", "implementer=b,reviewer-a=c,reviewer-b=d"],
    ["a naming that leaves the last role out", "planner=a,implementer=b,reviewer-a=c"],
    ["a naming with the roles in another order", "implementer=b,planner=a,reviewer-a=c,reviewer-b=d"],
    ["a naming with the reviewers swapped", "planner=a,implementer=b,reviewer-b=d,reviewer-a=c"],
    ["a naming that names a role twice", "planner=a,planner=a,implementer=b,reviewer-a=c,reviewer-b=d"],
    ["a naming with a fifth role", "planner=a,implementer=b,reviewer-a=c,reviewer-b=d,owner=e"],
    ["a naming with a space", "planner=a, implementer=b,reviewer-a=c,reviewer-b=d"],
    ["a naming with a trailing comma", "planner=a,implementer=b,reviewer-a=c,reviewer-b=d,"],
    ["a naming with an empty actor", "planner=,implementer=b,reviewer-a=c,reviewer-b=d"],
    ["a naming with a capital in an actor", "planner=A,implementer=b,reviewer-a=c,reviewer-b=d"],
    ["a naming with a dash at the start of an actor", "planner=-a,implementer=b,reviewer-a=c,reviewer-b=d"],
    ["a naming with a double dash in an actor", "planner=a--b,implementer=b,reviewer-a=c,reviewer-b=d"],
    ["a naming that is an object", { planner: "a", implementer: "b", "reviewer-a": "c", "reviewer-b": "d" }],
    ["a naming with an underscore in a role", "planner=a,implementer=b,reviewer_a=c,reviewer_b=d"],
    ["a name and an override", "second,planner=a"],
  ])("refuses %s as cast (ST-107)", (_name, cast) => {
    expect(ok(rec([], { cast }))).toBe(false);
  });

  it.each([
    ["an empty cast", ""],
    ["a cast with a capital", "Cast"],
    ["a cast with a dash", "a-b"],
    ["a cast with an underscore", "a_b"],
    ["a number", 1],
    ["null", null],
  ])("refuses %s as cast (ST-32, 4.1)", (_name, cast) => {
    expect(ok(rec([], { cast }))).toBe(false);
  });

  it.each([
    ["a record number other than 1", { record: 2 }],
    ["an id that starts with a dash", { id: "-A" }],
    ["an id with a dot", { id: "A.1" }],
    ["an empty id", { id: "" }],
    ["a unit with a slash", { unit: "A/1" }],
    ["an unknown key in the header", { extra: 1 }],
  ])("refuses %s", (_name, header) => {
    expect(ok(rec([], header))).toBe(false);
  });

  it("refuses a record with a missing key and a non-array of rounds", () => {
    expect(ok({ record: 1, id: "A", kind: "docs" })).toBe(false);
    expect(ok({ record: 1, id: "A", kind: "docs", rounds: {} })).toBe(false);
  });

  it.each([
    ["brief", "implementer", { brief: OLD_BRIEF }],
    ["brief", "owner", { brief: OLD_BRIEF }],
    ["question", "reviewer-a", { brief: OLD_BRIEF }],
    ["basis", "reviewer-b", { commit: H(1) }],
    ["diff", "reviewer-b", { commit: H(1), since: H(2) }],
    ["full", "implementer", { commit: H(1) }],
    ["intent", "reviewer-a", { commit: H(1), answer: answerLink(1) }],
  ])("refuses a %s round of the role %s", (scope, role, fields) => {
    expect(ok(withRound(rd(scope, role, fields)))).toBe(false);
  });

  it.each([
    ["a brief round without brief", rd("brief", "reviewer-a")],
    ["a brief round with a commit", rd("brief", "reviewer-a", { brief: OLD_BRIEF, commit: H(1) })],
    ["a question round with an answer", rd("question", "implementer", { brief: OLD_BRIEF, answer: answerLink(1) })],
    ["a question round without brief", rd("question", "implementer")],
    ["a diff round with an answer", rd("diff", "reviewer-a", { commit: H(1), since: H(2), answer: answerLink(1) })],
    ["an intent round with since", rd("intent", "reviewer-b", { commit: H(1), since: H(2), answer: answerLink(1) })],
    ["a full round without commit", rd("full", "reviewer-a")],
    ["a basis round without commit", rd("basis", "reviewer-a")],
    ["a basis round with since", rd("basis", "reviewer-a", { commit: H(1), since: H(2) })],
    ["a diff round without since", rd("diff", "reviewer-a", { commit: H(1) })],
    ["a diff round without commit", rd("diff", "reviewer-a", { since: H(1) })],
    ["a full round of the first reviewer with an answer", rd("full", "reviewer-a", { commit: H(1), answer: answerLink(1) })],
    ["a full round of the second reviewer without an answer", rd("full", "reviewer-b", { commit: H(1) })],
    ["an intent round without an answer", rd("intent", "reviewer-b", { commit: H(1) })],
    ["an unknown scope", rd("late", "reviewer-a", { commit: H(1) })],
    ["an unknown key in a round", { ...fullA(H(1)), extra: 1 }],
    ["a commit that is short", basisA("abc")],
    ["a commit in upper case", basisA("A".repeat(40))],
    ["a brief text of 40 digits", briefA("a".repeat(40))],
  ])("refuses %s", (_name, round) => {
    expect(ok(withRound(round))).toBe(false);
  });

  it("takes causes only with findings, and then at least one", () => {
    expect(ok(withRound(rd("full", "reviewer-a", { commit: H(1) }, { code: 1 })))).toBe(false);
    expect(ok(withRound({ ...fullA(H(1)), causes: { "test-gap": 1 } }))).toBe(false);
    expect(ok(withRound({ ...rd("full", "reviewer-a", { commit: H(1) }), verdict: "findings" }))).toBe(false);
    expect(ok(withRound(rd("full", "reviewer-a", { commit: H(1) }, {})))).toBe(false);
    expect(ok(withRound(rd("full", "reviewer-a", { commit: H(1) }, { "test-gap": 2, "code-rule": 1 })))).toBe(true);
    expect(ok(withRound({ ...fullA(H(1)), verdict: "approved" }))).toBe(false);
  });

  it.each([[0], [-1], [1.5], ["1"]])("refuses the count %s of a cause", (count) => {
    expect(ok(withRound(fullA(H(1), { "test-gap": count })))).toBe(false);
  });

  it("refuses a cause that is not on the list", () => {
    expect(ok(withRound(fullA(H(1), { sloppy: 1 })))).toBe(false);
  });

  it.each([
    ["a full round answer of this form", fullB(H(1), 7), true],
    ["an answer on issues in a full round", rd("full", "reviewer-b", { commit: H(1), answer: answerLink(7, "issues") }), false],
    ["an answer on issues in an intent round", rd("intent", "reviewer-b", { commit: H(1), answer: answerLink(7, "issues") }), false],
    ["a brief answer on pull", rd("brief", "reviewer-b", { brief: OLD_BRIEF, answer: answerLink(7) }), true],
    ["a brief answer on issues", rd("brief", "reviewer-a", { brief: OLD_BRIEF, answer: answerLink(7, "issues") }), true],
    ["a brief answer on commit", rd("brief", "reviewer-a", { brief: OLD_BRIEF, answer: answerLink(7, "commit") }), false],
    ["an owner and a name with . _ -", rd("intent", "reviewer-b", { commit: H(1), answer: answerLink(7, "pull", "o.w_n-1/n.a_m-e") }), true],
    ["a comment id with a leading zero", rd("intent", "reviewer-b", { commit: H(1), answer: answerLink(7).replace("-7", "-07") }), false],
    ["a number with a leading zero", rd("intent", "reviewer-b", { commit: H(1), answer: answerLink(7).replace("pull/80", "pull/080") }), false],
    ["a zero number", rd("intent", "reviewer-b", { commit: H(1), answer: answerLink(7, "pull", REPO_FOR_TEST, 0) }), false],
    ["a zero comment id", rd("intent", "reviewer-b", { commit: H(1), answer: answerLink(0) }), false],
    ["http", rd("intent", "reviewer-b", { commit: H(1), answer: answerLink(7).replace("https", "http") }), false],
    ["another host", rd("intent", "reviewer-b", { commit: H(1), answer: answerLink(7).replace("github.com", "example.com") }), false],
    ["a space in the owner", rd("intent", "reviewer-b", { commit: H(1), answer: answerLink(7, "pull", "o w/n") }), false],
    ["something after the id", rd("intent", "reviewer-b", { commit: H(1), answer: `${answerLink(7)}x` }), false],
    ["a path after the name", rd("intent", "reviewer-b", { commit: H(1), answer: answerLink(7, "pull", "o/n/x") }), false],
  ])("answer: %s", (_name, round, accepted) => {
    expect(ok(withRound(round))).toBe(accepted);
  });

  it("splits an answer into owner, name, number and comment id", () => {
    expect(answerParts("https://github.com/O.w/N-m/pull/7#issuecomment-12345678901234567890")).toEqual({ owner: "O.w", name: "N-m", number: "7", id: 12345678901234567890n });
  });
});

describe("the field from of a brief round (brief ST-50)", () => {
  it.each([
    ["a clear brief round of the first reviewer", linkA(OLD_BRIEF, "c".repeat(64))],
    ["a clear brief round of the second reviewer", linkB(OLD_BRIEF, "c".repeat(64))],
    ["a clear brief round of the second reviewer with an answer", rd("brief", "reviewer-b", { brief: OLD_BRIEF, from: "c".repeat(64), answer: answerLink(7, "issues") })],
  ])("accepts from on %s", (_name, round) => {
    expect(ok(withRound(round))).toBe(true);
  });

  it.each([
    ["a brief round of the first reviewer with findings", rd("brief", "reviewer-a", { brief: OLD_BRIEF, from: "c".repeat(64) }, FINDING), linkA(OLD_BRIEF, "c".repeat(64))],
    ["a brief round of the second reviewer with findings", rd("brief", "reviewer-b", { brief: OLD_BRIEF, from: "c".repeat(64) }, FINDING), linkB(OLD_BRIEF, "c".repeat(64))],
    ["a question round", rd("question", "implementer", { brief: OLD_BRIEF, from: "c".repeat(64) }), rd("question", "implementer", { brief: OLD_BRIEF })],
    ["a plan round", { ...planA(), from: "c".repeat(64) }, planA()],
    ["a basis round", rd("basis", "reviewer-a", { commit: H(1), from: "c".repeat(64) }), basisA(H(1))],
    ["a diff round", rd("diff", "reviewer-a", { commit: H(2), since: H(1), from: "c".repeat(64) }), diffA(H(2), H(1))],
    ["a full round of the first reviewer", rd("full", "reviewer-a", { commit: H(1), from: "c".repeat(64) }), fullA(H(1))],
    ["a full round of the second reviewer", rd("full", "reviewer-b", { commit: H(1), answer: answerLink(1), from: "c".repeat(64) }), fullB(H(1), 1)],
    ["an intent round", rd("intent", "reviewer-b", { commit: H(1), answer: answerLink(1), from: "c".repeat(64) }), intentB(H(1), 1)],
  ])("refuses from on %s, and accepts the round without it and a clear brief round with from", (_name, withFrom, without) => {
    expect(ok(withRound(withFrom))).toBe(false);
    expect(ok(withRound(without))).toBe(true);
    expect(ok(withRound(linkA(OLD_BRIEF, "c".repeat(64))))).toBe(true);
  });

  it.each([
    ["40 digits", "c".repeat(40)],
    ["upper case", "C".repeat(64)],
    ["an empty text", ""],
  ])("refuses a from of %s, and accepts one of 64 lower-case digits", (_name, from) => {
    expect(ok(withRound(linkA(OLD_BRIEF, from)))).toBe(false);
    expect(ok(withRound(linkA(OLD_BRIEF, "c".repeat(64))))).toBe(true);
  });
});

describe("(l) config in the record schema (ST-63)", () => {
  it.each([
    ["brief", briefA()],
    ["question", rd("question", "implementer", { brief: OLD_BRIEF })],
    ["basis", basisA(H(1))],
    ["diff", diffA(H(2), H(1))],
    ["intent", intentB(H(2), 10)],
  ] as const)("refuses config on a %s round", (_name, round) => {
    expect(recordSchema.safeParse(rec([round])).success).toBe(true);
    expect(recordSchema.safeParse(rec([{ ...round, config: ["AGENTS.md"] }])).success).toBe(false);
  });

  it.each([
    ["empty list", []],
    ["empty path", ["AGENTS.md", ""]],
    ["repeated path", ["AGENTS.md", "other", "AGENTS.md"]],
    ["scalar", "AGENTS.md"],
    ["null", null],
    ["non-string member", ["AGENTS.md", 1]],
  ] as const)("refuses an invalid config on either full round (%s)", (_name, config) => {
    for (const round of [fullA(H(2)), fullB(H(2), 10)]) {
      expect(recordSchema.safeParse(rec([{ ...round, config }])).success).toBe(false);
    }
  });
});

describe("the place that a finding about a brief or a plan points at", () => {
  it.each([
    ["a key of the brief", { ...briefA(OLD_BRIEF, FINDING), at: ["goal[2]", "scope.not_ours"] }, true],
    ["a key of the plan", { ...planA(undefined, FINDING), at: ["design_changes[7].decides"] }, true],
    ["a key that the form does not have", { ...briefA(OLD_BRIEF, FINDING), at: ["facts"] }, false],
    ["a key of the other form", { ...briefA(OLD_BRIEF, FINDING), at: ["done_when[0].check"] }, false],
    ["a place beyond the most that a list holds", { ...briefA(OLD_BRIEF, FINDING), at: ["goal[3]"] }, false],
    ["a key that the machine judges", { ...briefA(OLD_BRIEF, FINDING), at: ["parent"] }, false],
    ["a key under a text", { ...briefA(OLD_BRIEF, FINDING), at: ["goal[0].why"] }, false],
    ["the whole of the scope", { ...briefA(OLD_BRIEF, FINDING), at: ["scope"] }, false],
    ["words after the key", { ...briefA(OLD_BRIEF, FINDING), at: ["goal[0] says too little"] }, false],
    ["an empty list", { ...briefA(OLD_BRIEF, FINDING), at: [] }, false],
    ["a clear round", { ...briefA(), at: ["goal[0]"] }, false],
    ["a round of another scope", { ...fullA(H(1), FINDING), at: ["goal[0]"] }, false],
  ])("%s", (_name, round, accepted) => {
    expect(ok(withRound(round))).toBe(accepted);
  });

  it("reads a record only as it is written: a key that stands twice is not one", () => {
    const text = JSON.stringify(rec([]), null, 2);
    expect(readRecord(`${text}\n`)).toBeDefined();
    expect(readRecord(text.replace('"id"', '"id": "more words",\n  "id"'))).toBeUndefined();
    expect(readRecord("{")).toBeUndefined();
  });

  it("refuses a round of a plan that does not name the brief", () => {
    expect(ok(withRound(rd("plan", "reviewer-a", { plan: OLD_BRIEF })))).toBe(false);
  });
});

describe("(l) config in the record schema (ST-63)", () => {
  it.each([
    ["brief", briefA()],
    ["question", rd("question", "implementer", { brief: OLD_BRIEF })],
    ["basis", basisA(H(1))],
    ["diff", diffA(H(2), H(1))],
    ["intent", intentB(H(2), 10)],
  ] as const)("refuses config on a %s round", (_name, round) => {
    expect(recordSchema.safeParse(rec([round])).success).toBe(true);
    expect(recordSchema.safeParse(rec([{ ...round, config: ["AGENTS.md"] }])).success).toBe(false);
  });

  it.each([
    ["empty list", []],
    ["empty path", ["AGENTS.md", ""]],
    ["repeated path", ["AGENTS.md", "other", "AGENTS.md"]],
    ["scalar", "AGENTS.md"],
    ["null", null],
    ["non-string member", ["AGENTS.md", 1]],
  ] as const)("refuses an invalid config on either full round (%s)", (_name, config) => {
    for (const round of [fullA(H(2)), fullB(H(2), 10)]) {
      expect(recordSchema.safeParse(rec([{ ...round, config }])).success).toBe(false);
    }
  });
});
