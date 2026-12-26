import { describe, expect, it } from "vitest";
import { FRAMEWORK_DETAIL_WORDS, REFUSALS, readRefusal, refusalDetail } from "@kaninabe/contract/plan";
import type { RefusalKind, Stage } from "@kaninabe/contract/plan";

// D-01a, arch/v3/interfaces.md 4.1 `./plan` and the word table of 4.3: the one writer (CT-129) and the one reader (CT-130) of the detail of a refusal.
// The book writes only the types of the two functions. The words that each stage may carry are written here from the word table of 4.3.

const STAGES: readonly Stage[] = ["role", "premise", "state", "guard", "resend", "race", "post"];
const CODES = ["UC403", "UC409", "UC412"] as const;
type Code = (typeof CODES)[number];

/** The words that the table of 4.3 names for each stage, as the reader has to take them. */
type Naming = Readonly<Record<Stage, readonly string[]>>;
const NAMED_AT: Naming = {
  role: [],
  premise: ["target_missing", "stale"],
  state: ["invalid_from", "unknown_event"],
  guard: ["guard_unsatisfied", "append_full"],
  resend: ["resend_input_mismatch", "resend_already_saved", "resend_expired", "resend_target_deleted"],
  race: ["stale"],
  post: [],
};
/** Words without a name, of the form of a detail word: what a product declares. */
const DECLARED = "over_limit";
const DECLARED_WORDS: readonly string[] = [DECLARED, "limit_2"];
/** The stages that may carry no word, and the stages that may carry a declared word. */
const BARE: readonly Stage[] = ["role", "guard", "post"];
const DECLARING: readonly Stage[] = ["guard", "post"];
const KIND_OF_STAGE: Readonly<Record<Stage, RefusalKind>> = { role: "forbidden", premise: "conflict", state: "conflict", guard: "guard", resend: "conflict", race: "conflict", post: "conflict" };
const CODE_OF_KIND: Readonly<Record<RefusalKind, Code>> = { forbidden: "UC403", guard: "UC412", conflict: "UC409" };

/** Every word that has a name (the framework words, the engine reasons, the words of the table), no word, and the declared words. */
const namedWords: readonly string[] = [
  ...new Set([...Object.keys(FRAMEWORK_DETAIL_WORDS), ...Object.values(REFUSALS).flatMap((row) => [...row.engineReasons]), ...Object.values(NAMED_AT).flat()]),
];
const WORDS: readonly (string | null)[] = [null, ...namedWords, ...DECLARED_WORDS];

/** At `resend` three words of the framework are of the kind `guard`; everywhere else the stage says the kind. */
const kindAt = (stage: Stage, word: string | null): RefusalKind =>
  stage === "resend" && ["resend_input_mismatch", "resend_expired", "resend_target_deleted"].includes(word ?? "") ? "guard" : KIND_OF_STAGE[stage];

type Readable = (stage: Stage, word: string | null) => boolean;
/** Whether the decision lets the stage carry the word, for a given naming table. */
const carries = (naming: Naming, extra: readonly (readonly [Stage, string])[] = []): Readable => (stage, word) => {
  if (word === null) return BARE.includes(stage);
  if (naming[stage].includes(word) || extra.some(([at, added]) => at === stage && added === word)) return true;
  return DECLARING.includes(stage) && DECLARED_WORDS.includes(word);
};

/** Every combination of a stage, a word and a code on which the reader does not answer as `readable` says. */
const mismatches = (readable: Readable): string[] =>
  STAGES.flatMap((stage) =>
    WORDS.flatMap((word) =>
      CODES.flatMap((code) => {
        const read = readRefusal(code, refusalDetail(stage, word));
        const kind = kindAt(stage, word);
        const expected = readable(stage, word) && CODE_OF_KIND[kind] === code ? { kind, stage, word } : undefined;
        return JSON.stringify(read) === JSON.stringify(expected) ? [] : [`${stage} ${String(word)} ${code}`];
      }),
    ),
  );

describe("CT-129 the writer of a refusal detail", () => {
  it("CT-129 writes the stage and the word as one JSON text, in this order", () => {
    expect(refusalDetail("role", null)).toBe('{"stage":"role","word":null}');
    expect(refusalDetail("state", "invalid_from")).toBe('{"stage":"state","word":"invalid_from"}');
  });

  it("CT-129 writes a pair that the reader refuses, and does not throw", () => {
    expect(refusalDetail("role", "stale")).toBe('{"stage":"role","word":"stale"}');
    expect(readRefusal("UC403", refusalDetail("role", "stale"))).toBeUndefined();
  });

  it("CT-129 control: another stage or word gives another text", () => {
    const written = refusalDetail("premise", "stale");
    expect(refusalDetail("race", "stale")).not.toBe(written);
    expect(refusalDetail("premise", "target_missing")).not.toBe(written);
  });
});

describe("CT-130 the reader of a refusal detail", () => {
  const role = refusalDetail("role", null);

  it("CT-130 reads what the writer writes, with the kind that the code says", () => {
    expect(readRefusal("UC403", role)).toStrictEqual({ kind: "forbidden", stage: "role", word: null });
    expect(readRefusal("UC409", refusalDetail("state", "invalid_from"))).toStrictEqual({ kind: "conflict", stage: "state", word: "invalid_from" });
  });

  it.each([
    ["no detail", null],
    ["an empty text", ""],
    ["a text that is not JSON", '{"stage":"role","word":null'],
    ["a JSON text that is no object", '"role"'],
    ["a JSON null", "null"],
    ["a list", '["role",null]'],
    ["no stage", '{"word":null}'],
    ["no word", '{"stage":"role"}'],
    ["a stage that is none", '{"stage":"roles","word":null}'],
    ["a stage that is a name of every object", '{"stage":"toString","word":null}'],
    ["a word that is a number", '{"stage":"role","word":1}'],
    ["a space after a colon", '{"stage": "role","word":null}'],
    ["a space after the text", `${role} `],
    ["the members in the other order", '{"word":null,"stage":"role"}'],
    ["one member more", '{"stage":"role","word":null,"extra":1}'],
    ["the same member twice", '{"stage":"role","stage":"role","word":null}'],
  ])("CT-130 gives undefined for %s", (_case, detail) => {
    expect(readRefusal("UC403", detail)).toBeUndefined();
  });

  it.each([
    ["UC412", '{"stage":"guard","word":true}'],
    ["UC412", '{"stage":"guard","word":1}'],
    ["UC409", '{"stage":"post","word":["over_limit"]}'],
    ["UC409", '{"stage":"post","word":{"word":"over_limit"}}'],
  ])("CT-130 gives undefined under %s for a word that is no text: %s", (code, detail) => {
    expect(readRefusal(code, detail)).toBeUndefined();
  });

  // a name that every object has is no stage, also with a word that would pass at a stage
  it.each(['{"stage":"toString","word":"over_limit"}', '{"stage":"constructor","word":"over_limit"}', '{"stage":"__proto__","word":"over_limit"}'])("CT-130 gives undefined, and does not throw, for %s", (detail) => {
    expect(["UC403", "UC409", "UC412"].map((code) => readRefusal(code, detail))).toStrictEqual([undefined, undefined, undefined]);
  });

  it.each(["uc403", " UC403", "UC403 "])("CT-130 gives undefined for the code %j, which is not the very code", (code) => {
    expect(readRefusal(code, role)).toBeUndefined();
  });

  it("CT-130 gives undefined for a detail that is not the very text of the writer", () => {
    const others = [null, '{"stage":"role","word":null', '{"stage": "role","word":null}', '{"word":null,"stage":"role"}', '{"stage":"role","word":null,"extra":1}', '{"stage":"role","stage":"role","word":null}'];
    expect(others.map((detail) => readRefusal("UC403", detail))).toStrictEqual(others.map(() => undefined));
  });

  const stale = refusalDetail("race", "stale");

  it.each([
    // the same JSON value, with the first letter of the word written as an escape
    ["an escape for a letter of the word", stale.replace('"stale"', '"\\u0073tale"')],
    ["a space before the text", ` ${stale}`],
    ["a line break before the text", `\n${stale}`],
  ])("CT-130 gives undefined for %s, though it is the same JSON value", (_case, detail) => {
    expect(JSON.parse(detail)).toStrictEqual(JSON.parse(stale));
    expect(detail).not.toBe(stale);
    expect(readRefusal("UC409", detail)).toBeUndefined();
  });

  it("CT-130 control: the very text of the writer for the same pair is read", () => {
    expect(readRefusal("UC409", stale)).toStrictEqual({ kind: "conflict", stage: "race", word: "stale" });
  });

  it("CT-130 gives undefined for a code that is no refusal, and for a stage of another kind than the code", () => {
    expect(["23505", "40001", "UC400", ""].map((code) => readRefusal(code, role))).toStrictEqual([undefined, undefined, undefined, undefined]);
    expect([readRefusal("UC409", role), readRefusal("UC412", role)]).toStrictEqual([undefined, undefined]);
  });

  it.each([
    ["guard", "resend_input_mismatch"],
    ["guard", "resend_already_saved"],
    ["guard", "resend_expired"],
    ["guard", "resend_target_deleted"],
    ["guard", "stale"],
    ["guard", "guard_unknown"],
    ["post", "guard_unsatisfied"],
    ["post", "append_full"],
    ["post", "target_missing"],
    ["premise", "invalid_from"],
  ] as const)("CT-130 gives undefined at %s for the named word %s, under every code", (stage, word) => {
    expect(CODES.map((code) => readRefusal(code, refusalDetail(stage, word)))).toStrictEqual([undefined, undefined, undefined]);
  });

  it("CT-130 gives undefined at every stage for role_forbidden", () => {
    expect(STAGES.flatMap((stage) => CODES.map((code) => readRefusal(code, refusalDetail(stage, "role_forbidden")))).filter((read) => read !== undefined)).toStrictEqual([]);
  });

  it.each(["", "Bad-Word", "1st", "_x", "over limit", "overLimit", "over-limit", "over_limit\n"])("CT-130 gives undefined at guard and post for the word %j, which has not the form of a detail word", (word) => {
    expect([readRefusal("UC412", refusalDetail("guard", word)), readRefusal("UC409", refusalDetail("post", word))]).toStrictEqual([undefined, undefined]);
  });

  it.each(["premise", "state", "race", "resend"] as const)("CT-130 gives undefined at %s without a word", (stage) => {
    expect(CODES.map((code) => readRefusal(code, refusalDetail(stage, null)))).toStrictEqual([undefined, undefined, undefined]);
  });

  it("CT-130 reads resend_already_saved only with UC409, and the three other words of the resend only with UC412", () => {
    const codesOf = (word: string): string[] => CODES.filter((code) => readRefusal(code, refusalDetail("resend", word)) !== undefined);
    expect(codesOf("resend_already_saved")).toStrictEqual(["UC409"]);
    expect(["resend_input_mismatch", "resend_expired", "resend_target_deleted"].map(codesOf)).toStrictEqual([["UC412"], ["UC412"], ["UC412"]]);
  });

  it("CT-130 reads append_full only at guard", () => {
    const read = STAGES.filter((stage) => CODES.some((code) => readRefusal(code, refusalDetail(stage, "append_full")) !== undefined));
    expect(read).toStrictEqual(["guard"]);
  });

  it("CT-130 answers every stage, word and code as the decision says", () => {
    expect(namedWords).toHaveLength(12);
    expect(mismatches(carries(NAMED_AT))).toStrictEqual([]);
  });

  it("CT-130 control: guard takes guard_unsatisfied and a declared word, premise takes stale", () => {
    expect(readRefusal("UC412", refusalDetail("guard", "guard_unsatisfied"))).toStrictEqual({ kind: "guard", stage: "guard", word: "guard_unsatisfied" });
    expect(readRefusal("UC412", refusalDetail("guard", DECLARED))).toStrictEqual({ kind: "guard", stage: "guard", word: DECLARED });
    expect(readRefusal("UC409", refusalDetail("premise", "stale"))).toStrictEqual({ kind: "conflict", stage: "premise", word: "stale" });
  });

  it("CT-130 control: resend_expired read with UC409 is no refusal", () => {
    expect(readRefusal("UC412", refusalDetail("resend", "resend_expired"))).toStrictEqual({ kind: "guard", stage: "resend", word: "resend_expired" });
    expect(readRefusal("UC409", refusalDetail("resend", "resend_expired"))).toBeUndefined();
  });

  it("CT-130 control: a table without one pair, or with one pair more, is seen as a mismatch", () => {
    expect(mismatches(carries({ ...NAMED_AT, race: [] }))).toStrictEqual(["race stale UC409"]);
    expect(mismatches(carries(NAMED_AT, [["role", DECLARED]]))).toStrictEqual(["role over_limit UC403"]);
  });
});
