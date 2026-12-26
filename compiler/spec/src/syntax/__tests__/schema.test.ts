import { at, parseWith, s, sniffKind, type Infer, type Schema } from "@kaninabe/spec/syntax";
import { describe, expect, it } from "vitest";

const FILE = "docs/specs/loan.md";
const doc = (yaml: string): string => `---\n${yaml}\n---\n`;
/** The findings as `check pointer`, sorted: their order is not promised. */
const found = (body: Schema<unknown>, yaml: string): readonly string[] => parseWith(body, doc(yaml), FILE).findings.map(({ check, at: { pointer } }) => `${check} ${pointer ?? "-"}`).sort();
/** The texts for the key `a` that do not give `expected`. */
const others = (expected: string, item: Schema<unknown>, texts: readonly string[]): readonly string[] => texts.filter((text) => found(s.object({ a: item }), `a: ${text}`).join() !== expected);

const EVENT = s.object({ by: s.list(s.name("role", "who may")), guard: s.condition("guard", "when it may"), note: s.opt(s.text("a note"), "neutral") });
const BODY = s.object({
  id: s.text("the id"),
  count: s.int("how many", { min: 1, max: 9 }),
  events: s.map(EVENT, "the events"),
  tags: s.opt(s.list(s.oneOf(["new", "old"], "a tag")), "neutral"),
  is_open: s.opt(s.bool("whether it is open"), "neutral"),
});
const GOOD = "id: loan\ncount: 3\nevents:\n  lend: { by: [staff], guard: true }\n  close: { by: [], guard: \"loan.is_late\", note: late }";

describe("parseWith: the value", () => {
  it("SY-033 gives the values, and the pointer of each mapping that has a schema", () => {
    expect(parseWith(BODY, doc(GOOD), FILE)).toEqual({
      ok: true, findings: [],
      value: {
        $at: "", id: "loan", count: 3,
        events: { lend: { $at: "events.lend", by: ["staff"], guard: true }, close: { $at: "events.close", by: [], guard: "loan.is_late", note: "late" } },
      },
    });
  });
  it("SY-033 gives the values that are easy to lose as they are", () => {
    const body = s.object({ a: s.bool("yes or no"), b: s.int("a number"), c: s.text("a text"), d: s.list(s.text("a text")) });
    expect(parseWith(body, doc('a: false\nb: 0\nc: " x "\nd: []'), FILE)).toEqual({ ok: true, value: { $at: "", a: false, b: 0, c: " x ", d: [] }, findings: [] });
  });
  it("SY-033 gives the signs that another language reads as they are", () => {
    const signs = "it's \\ \" ; -- $$ /* */ %s";
    const body = s.object({ a: s.text("a text"), b: s.name("role", "a role"), c: s.condition("guard", "a condition") });
    expect(parseWith(body, doc(["a", "b", "c"].map((key) => `${key}: ${JSON.stringify(signs)}`).join("\n")), FILE)).toEqual({ ok: true, value: { $at: "", a: signs, b: signs, c: signs }, findings: [] });
  });
  it("SY-033 gives a pair in a list as a mapping, with its values", () => {
    const body = s.object({ a: s.list(s.map(s.int("a number"))) });
    expect([parseWith(body, doc("a: [b: 5]"), FILE), found(body, "a: [b: on]"), found(body, "a: [b: ]")]).toEqual([{ ok: true, value: { $at: "", a: [{ b: 5 }] }, findings: [] }, ["SYN1 -"], ["SYN5 a[0].b"]]);
  });
  it("SY-033 gives a mapping in a list its pointer", () => {
    const body = s.object({ a: s.object({ b: s.list(s.object({ c: s.object({}) })) }) });
    expect(parseWith(body, doc("a: { b: [ { c: {} }, { c: {} } ] }"), FILE)).toMatchObject({ value: { a: { $at: "a", b: [{ $at: "a.b[0]", c: { $at: "a.b[0].c" } }, { $at: "a.b[1]", c: { $at: "a.b[1].c" } }] } } });
  });
  it("SY-033 control: the value has the type that the schema says", () => {
    const result = parseWith(BODY, doc(`${GOOD}\ntags: [new]`), FILE);
    if (!result.ok) throw new Error("The text is good.");
    const { id, count, events, tags }: Infer<typeof BODY> = result.value;
    const guards: readonly (string | true)[] = Object.values(events).map(({ guard }) => guard);
    const first: "new" | "old" | undefined = tags?.[0];
    // @ts-expect-error: `note` may be left out.
    const notes: readonly string[] = Object.values(events).map(({ note }) => note);
    expect([id.length, count + 1, guards, first, notes]).toEqual([4, 4, [true, "loan.is_late"], "new", [undefined, "late"]]);
  });

  it("SY-034 refuses a text without front matter, and what sniffKind refuses", () => {
    for (const text of ["# Loan\n", "", "---\nid: a\n", "\uD800", doc(`${GOOD} # late`), doc(`${GOOD}\n"x": !<own%20number> "5"`)]) {
      expect(parseWith(BODY, text, FILE)).toMatchObject({ ok: false, findings: [{ check: "SYN1", severity: "error", at: { file: FILE } }] });
    }
    expect(parseWith(BODY, "# Loan\n", FILE).findings[0]?.message).toMatch(/^Line 1:/u);
    const late = doc(`${GOOD} # late`);
    expect(parseWith(BODY, late, FILE)).toEqual(sniffKind(late, FILE));
  });
  it("SY-034 control: an empty front matter is read, and lacks its keys", () => {
    expect(parseWith(s.object({}), "---\n---\n", FILE)).toEqual({ ok: true, value: { $at: "" }, findings: [] });
    expect(found(s.object({ id: s.text("the id") }), "")).toEqual(["SYN4 id"]);
  });

  it("SY-035 skips the key doc_type of the top, whatever it holds", () => {
    expect([found(BODY, `doc_type: state_spec\n${GOOD}`), found(BODY, `doc_type: [1]\n${GOOD}`)]).toEqual([[], []]);
  });
  it("SY-035 control: deeper down it is a key like any other", () => {
    expect(found(s.object({ a: s.object({}) }), "a: { doc_type: state_spec }")).toEqual(["SYN3 a.doc_type"]);
  });
});

describe("parseWith: the findings", () => {
  it("SY-036 gives SYN3 for a key that the schema does not name, at any depth", () => {
    expect(found(BODY, `${GOOD.replace("note", "notes")}\nID: a\n$at: b\ntoString: c`)).toEqual(["SYN3 $at", "SYN3 ID", "SYN3 events.close.notes", "SYN3 toString"]);
  });
  it("SY-036 control: a mapping takes any key", () => {
    expect(found(s.object({ a: s.map(s.text("a text")) }), "a: { ID: x, $at: w, toString: z }")).toEqual([]);
  });

  it("SY-037 gives SYN4 for a key that is left out, at any depth", () => {
    expect(found(BODY, "events: { lend: { guard: true }, close: { by: [] } }")).toEqual(["SYN4 count", "SYN4 events.close.guard", "SYN4 events.lend.by", "SYN4 id"]);
  });
  it("SY-037 control: a key declared with opt may be left out, and is not in the value", () => {
    const result = parseWith(s.object({ a: s.opt(s.text("a text"), "strict"), b: s.opt(s.text("a text"), "neutral") }), doc(""), FILE);
    expect(result).toEqual({ ok: true, value: { $at: "" }, findings: [] });
  });

  it("SY-038 gives SYN5 for a value of another form", () => {
    expect(others("SYN5 a", s.text("a text"), ["5", "true", '""', '" \\t"', "[x]", "{ b: x }"])).toEqual([]);
    expect(others("SYN5 a", s.name("role", "a role"), ["5", "true", '""', '" "', "[x]"])).toEqual([]);
    expect(others("SYN5 a", s.expr("when", "an expression"), ["true", "5", '" "'])).toEqual([]);
    expect(others("SYN5 a", s.bool("yes or no"), ['"true"', "1", "[true]"])).toEqual([]);
    expect(others("SYN5 a", s.oneOf(["new", "old"], "a state"), ["New", '"new "', "true", "[new]", "toString"])).toEqual([]);
    expect(others("SYN5 a", s.int("a number", { min: 1, max: 9 }), ["0", "10", "1.5", '"3"', "true", "-3"])).toEqual([]);
    expect(others("SYN5 a", s.int("a number", { min: 1 }), ["0"])).toEqual([]);
    expect([others("SYN5 a", s.int("a number", { min: 0 }), ["-1"]), others("SYN5 a", s.int("a number", { max: 0 }), ["1"])]).toEqual([[], []]);
    expect(others("SYN5 a", s.int("a number", { max: 9 }), ["10"])).toEqual([]);
    expect(others("SYN5 a", s.list(s.text("a text")), ["x", "{ b: x }", "5"])).toEqual([]);
    expect(others("SYN5 a", s.map(s.text("a text")), ["x", "[x]", "5"])).toEqual([]);
    expect(others("SYN5 a", s.object({}), ["x", "[]", "true"])).toEqual([]);
    expect(found(s.object({ a: s.list(s.map(s.int("a number"))) }), "a: [ { b: 1 }, { b: 2, c: x } ]")).toEqual(["SYN5 a[1].c"]);
    expect(found(s.object({ a: s.list(s.text("a text")) }), "a:\n  - x\n  -")).toEqual(["SYN5 a[1]"]);
  });
  it("SY-038 control: takes a value of the form", () => {
    expect(others("", s.text("a text"), ["x", '"5"', '"true"', '" x "'])).toEqual([]);
    expect(others("", s.bool("yes or no"), ["true", "false"])).toEqual([]);
    expect(others("", s.oneOf(["new", "old"], "a state"), ["new", '"old"'])).toEqual([]);
    expect(others("", s.int("a number", { min: 1, max: 9 }), ["1", "9"])).toEqual([]);
    expect([others("", s.int("a number", { min: 1 }), ["99"]), others("", s.int("a number", { max: 9 }), ["-99"])]).toEqual([[], []]);
    expect(others("", s.int("a number"), ["-9007199254740991", "9007199254740991", "0"])).toEqual([]);
    expect(others("", s.list(s.text("a text")), ["[]", "[x, w]"])).toEqual([]);
  });

  it("SY-039 gives SYN5 for a key that is written with nothing: that is no omission", () => {
    const items: readonly Schema<unknown>[] = [s.text("a"), s.bool("a"), s.int("a"), s.condition("guard", "a"), s.list(s.text("a")), s.map(s.text("a")), s.object({})];
    expect(items.flatMap((item) => found(s.object({ a: s.opt(item, "neutral") }), "a:"))).toEqual(items.map(() => "SYN5 a"));
  });
  it("SY-039 control: the key left out is taken", () => {
    expect(found(s.object({ a: s.opt(s.text("a"), "neutral") }), "")).toEqual([]);
  });

  it("SY-040 takes for a condition only a text or `true` without quotes", () => {
    expect(others("SYN5 a", s.condition("guard", "a condition"), ["false", '"true"', '"false"', '" true "', '""', "1", "[true]"])).toEqual([]);
  });
  it("SY-040 control: `true` and an expression are taken as written", () => {
    expect(others("", s.condition("guard", "a condition"), ["true", "is_late", '"true_love"', "\"loan.state == 'true'\""])).toEqual([]);
    expect(parseWith(s.object({ a: s.condition("when", "a condition") }), doc("a: true"), FILE)).toMatchObject({ value: { a: true } });
  });

  const PAIR = { a: s.opt(s.text("a"), "neutral"), b: s.opt(s.text("b"), "neutral"), c: s.opt(s.text("c"), "neutral") } as const;
  it("SY-041 gives SYN6 for a key without the one it requires", () => {
    const always = s.object(PAIR, [{ kind: "requires", key: "a", needs: "b" }]);
    const sometimes = s.object(PAIR, [{ kind: "requires", key: "a", needs: "b", when: { key: "c", equals: "x" } }]);
    expect([found(always, "a: x"), found(sometimes, "a: x\nc: x"), found(always, "a:")]).toEqual([["SYN6 b"], ["SYN6 b"], ["SYN5 a", "SYN6 b"]]);
    expect(found(s.object({ d: s.list(s.map(always)) }), "d: [ { e: { a: x } } ]")).toEqual(["SYN6 d[0].e.b"]);
    const flag = s.object({ on: s.bool("on or off"), a: s.opt(s.text("a"), "neutral") }, [{ kind: "requires", key: "on", needs: "a", when: { key: "on", equals: "true" } }]);
    const count = s.object({ c: s.int("a number"), a: s.opt(s.text("a"), "neutral") }, [{ kind: "requires", key: "c", needs: "a", when: { key: "c", equals: "1" } }]);
    expect([found(count, "c: 1"), found(count, "c: 1.0"), found(count, "c: 2")]).toEqual([["SYN6 a"], ["SYN6 a"], []]);
    expect([found(flag, "on: true"), found(flag, "on: false")]).toEqual([["SYN6 a"], []]);
  });
  it("SY-041 control: takes both, neither, and the other value of the condition", () => {
    const always = s.object(PAIR, [{ kind: "requires", key: "a", needs: "b" }]);
    const sometimes = s.object(PAIR, [{ kind: "requires", key: "a", needs: "b", when: { key: "c", equals: "x" } }]);
    expect([found(always, "a: x\nb: x"), found(always, "b: x"), found(always, "a: x\nb:").filter((one) => one !== "SYN5 b"), found(sometimes, "a: x\nc: w"), found(sometimes, "a: x"), found(sometimes, "c: x")]).toEqual([[], [], [], [], [], []]);
  });

  it("SY-042 gives SYN6 for two keys that exclude each other", () => {
    expect(found(s.object({ d: s.object(PAIR, [{ kind: "excludes", key: "a", with: "b" }]) }), "d: { a: x, b: x }")).toEqual(["SYN6 d.b"]);
    expect(found(s.object(PAIR, [{ kind: "excludes", key: "a", with: "b" }]), "a: x\nb:")).toEqual(["SYN5 b", "SYN6 b"]);
  });
  it("SY-042 control: takes one of them, or none", () => {
    const body = s.object(PAIR, [{ kind: "excludes", key: "a", with: "b" }]);
    expect([found(body, "a: x"), found(body, "b: x"), found(body, "c: x")]).toEqual([[], [], []]);
  });

  it("SY-043 gives SYN6 for none or more than one of the keys of a one_of", () => {
    const body = s.object({ d: s.object(PAIR, [{ kind: "one_of", keys: ["a", "b"] }]) });
    expect([found(body, "d: { c: x }"), found(body, "d: { a: x, b: x }")]).toEqual([["SYN6 d"], ["SYN6 d"]]);
    const three = s.object(PAIR, [{ kind: "one_of", keys: ["a", "b", "c"] }]);
    expect([found(three, "a: x\nb: x\nc: x"), found(three, "")]).toEqual([["SYN6 "], ["SYN6 "]]);
  });
  it("SY-043 control: takes exactly one", () => {
    const body = s.object(PAIR, [{ kind: "one_of", keys: ["a", "b"] }]);
    expect([found(body, "a: x"), found(body, "b: x\nc: x")]).toEqual([[], []]);
  });

  it("SY-044 gives SYN7 for a key that is not supported, whatever it holds", () => {
    const body = s.object({ a: s.unsupported("later", "v3.1") });
    expect([found(body, "a: x"), found(body, "a:"), found(body, "a: { b: 1 }")]).toEqual([["SYN7 a"], ["SYN7 a"], ["SYN7 a"]]);
    expect(found(s.object({ d: s.list(s.map(body)) }), "d: [ { e: { a: x } } ]")).toEqual(["SYN7 d[0].e.a"]);
  });
  it("SY-044 control: the key left out is taken", () => {
    expect(found(s.object({ a: s.unsupported("later", "v3.1") }), "")).toEqual([]);
  });

  it("SY-045 reports every problem of a readable front matter, and gives no value", () => {
    const body = s.object({ a: s.text("a"), b: s.int("b"), c: s.unsupported("later", "v3.1"), d: s.opt(s.text("d"), "neutral") }, [{ kind: "requires", key: "b", needs: "d" }]);
    const result = parseWith(body, doc("b: x\nc: 1\ne: 1"), FILE);
    expect(result).not.toHaveProperty("value");
    expect(found(body, "b: x\nc: 1\ne: 1")).toEqual(["SYN3 e", "SYN4 a", "SYN5 b", "SYN6 d", "SYN7 c"]);
    for (const { severity, message, fix, at: { file } } of result.findings) expect([severity, file, message === "", fix === ""]).toEqual(["error", FILE, false, false]);
  });
  it("SY-045 reports every relation that is broken", () => {
    const body = s.object(PAIR, [{ kind: "excludes", key: "a", with: "b" }, { kind: "requires", key: "b", needs: "c" }]);
    expect(found(body, "a: x\nb: x")).toEqual(["SYN6 b", "SYN6 c"]);
  });
  it("SY-045 control: the same text put right has none", () => {
    expect(found(s.object({ a: s.text("a"), b: s.int("b") }), "a: x\nb: 1")).toEqual([]);
  });
});

describe("at", () => {
  it("SY-046 gives the pointer that a finding about the child has", () => {
    const body = s.object({ d: s.object({ a: s.list(s.text("a")) }) });
    const result = parseWith(body, doc("d: { a: [x, w] }"), FILE);
    if (!result.ok) throw new Error("The text is good.");
    expect([at(result.value), at(result.value, "d"), at(result.value.d), at(result.value.d, "a", 1)]).toEqual(["", "d", "d", "d.a[1]"]);
    expect(found(body, "d: { a: [x, 1] }")).toEqual([`SYN5 ${at(result.value.d, "a", 1)}`]);
  });
  it("SY-046 control: another index is another pointer", () => {
    expect(at({ $at: "d" }, "a", 0)).toBe("d.a[0]");
  });
});
