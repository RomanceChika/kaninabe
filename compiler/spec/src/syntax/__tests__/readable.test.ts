import { sniffKind } from "@kaninabe/spec/syntax";
import { describe, expect, it } from "vitest";

const MAX_LENGTH = 1_048_576;
const HEAD = "doc_type: role_spec\n";
const checks = (yaml: string): string => sniffKind(`---\n${yaml}\n---\n`, "docs/specs/loan.md").findings.map((finding) => finding.check).join();
/** The lines that are taken, and the ones that are refused, behind a good `doc_type`. */
const taken = (lines: readonly string[]): readonly string[] => lines.filter((line) => checks(HEAD + line) === "");
const refused = (lines: readonly string[]): readonly string[] => lines.filter((line) => checks(HEAD + line) === "SYN1");

const sized = (length: number, filler: string): string => {
  const room = length - HEAD.length - 1;
  return `${HEAD}#${filler.repeat(Math.floor(room / filler.length))}${"x".repeat(room % filler.length)}`;
};

// Every form that YAML 1.1 or 1.2 reads as something else than text, but for the one form that is kept.
const TWO_WAYS = [
  ...["y", "n", "yes", "no", "on", "off", "null"].flatMap((word) => [word, word.toUpperCase(), `${word.charAt(0).toUpperCase()}${word.slice(1)}`]),
  "True", "TRUE", "False", "FALSE", "~", "=", "<<",
  "010", "00", "0o10", "0x1F", "-0x1f", "0b11", "1e3", "1E-3", "1.5e3", "1_000", "+5", ".5", "-.5", "5.", "-0", "-0.0", "01.5", ".inf", "-.INF", ".nan", ".NaN", "12:30", "12:30:45", "190:20:30.15",
  "2027-01-01", "2027-1-1", "2027-01-01T10:00:00Z", "2027-01-01 10:00:00", "2027-01-01\t10:00:00", "9007199254740992", "9007199254740993", "100000000000000000000", "-9007199254740992", "-12:30", "+0x1F", "2027-01-01t10:00:00Z", "2027-01-01T1:00:00.5 +09:00", "0.1234567890123456789",
];
const INDIRECT = [
  "a: !custom x", "a: !!js/function 'x'", "a: !!timestamp 2020-01-01", "a: !!binary aGk=", "a: !!set { x: null }", "a:\n  - b: !custom {}", "a: !!str 5", 'a: !!int "5"', "a: ! 5",
  // Names that an own type of this unit has, written out as a tag.
  'a: !<own%20number> "5"', 'a: !<own%20boolean> "true"', 'a: !<own%20nothing> ""', 'a: !<own%20two%20ways> "x"', "!!map { b: 1 }: c", "a:\n  # c\n  !x b",
  "a: &x 1", "a: &x { b: 1 }", "a: &x [1]\nb: *x", "a: *missing", "&x a: 1", "a: [ &x b ]", "a:\n  - &x b", "a: &x |-\n  b",
];
const MARKERS = ["%YAML 1.1", "%TAG ! !x", "%x", "...", "... # c", "--- { b: 1 }", "---\tb: 1", "---b: 1", "...b: 1"];
const OPEN_TEXTS = ["a: b\n  c", "a:\n  -b\n  -c", "a: [b\n  c]", "a:\n  - b\n    c", "? a\n  b\n: c", "a: b\n\n  c", "a: 1\n  2", 'a: \u3000"b\n  c', "a: b\n  \u3000#c"];
/** The value `b` on level `depth` of the front matter, in every form a level has. */
const levels = (depth: number): readonly string[] => [
  `a: ${"[".repeat(depth - 2)}b${"]".repeat(depth - 2)}`, `a:\n  ${"- ".repeat(depth - 2)}b`, `a: ${"{ c: ".repeat(depth - 2)}b${" }".repeat(depth - 2)}`,
  `a: ${depth % 2 === 0 ? "" : "["}${"[c: ".repeat(Math.floor((depth - 2) / 2))}b${"]".repeat(Math.ceil((depth - 2) / 2))}`,
  `${Array.from({ length: depth - 1 }, (_, indent) => `${" ".repeat(indent)}a:`).join("\n")}\n${" ".repeat(depth)}b`,
];
const nested = (depth: number, inner: string): string => `a: ${"[".repeat(depth)}${inner}${"]".repeat(depth)}`;
const LATE = [
  "a: b # c", "a: 1 # c", "a: # c", "a: 'b' # c", "a: [b] # c", "a: [b, # c\n  d]", "a:\n  - b # c", "a:\n  - # c\n    b", "a: b\t# c", "a: b #", "a: \"x#1;\" # c", "a: b # c # d", "a: x\n# y #2;\nb: z # w", "a: |- # c\n  b",
  // The value holds a sign that is not written as one.
  'a: "\\x232;" # c', 'a: "\\x231;" # c', 'a: "\\x230-2;" # c', 'a: "\\x230-1;\\x231-1;" # c',
];

describe("what a readable front matter is", () => {
  it("SY-008 refuses 1,048,577 code units", () => {
    expect([checks(sized(MAX_LENGTH + 1, "x")), checks(sized(MAX_LENGTH + 1, "\u{1F600}"))]).toEqual(["SYN1", "SYN1"]);
  });
  it("SY-008 control: one code unit less is read, also when it is all short lines", () => {
    expect([checks(sized(MAX_LENGTH, "x")), checks(sized(MAX_LENGTH, "\u{1F600}")), checks(sized(MAX_LENGTH, "\n")), checks(sized(MAX_LENGTH, "\n#"))]).toEqual(["", "", "", ""]);
  });

  it("SY-009 refuses what is not readable YAML", () => {
    expect(taken(["a: [", 'a: "x', "a: 1\na: 2", '"a": 1\na: 2', '"on": 1\non: 2', "a:\n\t- x", "a: b: c"])).toEqual([]);
  });
  it("SY-009 control: the same list closed is readable", () => {
    expect(refused(["a: []", "a: 1\nb: 2"])).toEqual([]);
  });

  it("SY-010 refuses every tag, anchor, alias and merge key", () => {
    expect(taken([...INDIRECT, "<<: { b: 1 }"])).toEqual([]);
  });
  it("SY-010 control: the same signs in quotes or inside a word are text", () => {
    expect(refused(['a: "&x"\nb: "*x"\n"<<": 1\nc: \'!!str 5\'', "a: b!c\nd: e&f\ng: h*i", "a:\n  # !x\n  b", "# &x\na: 1", "a: \u3000!x", "a: \u00a0*b"])).toEqual([]);
  });

  it("SY-011 refuses a line that the YAML reader takes for a sign to itself", () => {
    expect(taken(MARKERS)).toEqual([]);
  });
  it("SY-011 control: the same characters further in are text", () => {
    expect(refused(["a: 5%", "a: |-\n  %x", "a: |-\n  ...", "a: '--- b'", "--a: 1", "\"---a\": 1"])).toEqual([]);
  });

  it("SY-054 refuses a text without quotes that goes on on the next line", () => {
    expect(taken(OPEN_TEXTS)).toEqual([]);
  });
  it("SY-054 control: a text in quotes and a block may, and what follows a text may be a comment", () => {
    expect(refused(['a: "b\n  c"', "a: 'b\n  c'", "a: >-\n  b\n  c", "a:\n  b", "a: b\n\n# c\nd: e", "a: b\n  # c", "a:\n  - b\n  - c"])).toEqual([]);
  });

  it("SY-055 refuses a value that is more than 64 deep", () => {
    expect(taken([...levels(65), nested(100_000, "")])).toEqual([]);
  });
  it("SY-055 control: takes one of 64", () => {
    expect(refused(levels(64))).toEqual([]);
  });

  it("SY-012 refuses a list and a single value", () => {
    expect(["- doc_type: role_spec", "[a, b]", "role_spec", "1", "true"].filter((yaml) => checks(yaml) !== "SYN1")).toEqual([]);
  });
  it("SY-012 control: the item without its dash is a mapping", () => {
    expect(checks("doc_type: role_spec")).toBe("");
  });

  it("SY-013 refuses a text without quotes that reads two ways, as a value, an item and a key", () => {
    expect(taken(TWO_WAYS.flatMap((text) => [`a: ${text}`, `a:\n  - ${text}`, `a: [${text}]`]))).toEqual([]);
    expect(taken(TWO_WAYS.filter((text) => text !== "on").map((text) => `? ${text}\n: 1`))).toEqual([]);
    expect(taken(["a: on\n:b: 1", "a: on\r\n:b: 1", "a:\n  - on\n:b: 1", "a: on\n: b", "a: on\n# c\n:b: 1"])).toEqual([]);
  });
  it("SY-013 control: the same text in quotes, the one form of each value, and the key `on` are taken", () => {
    expect(refused(TWO_WAYS.flatMap((text) => (text === "null" ? [`a: "${text}"`] : [`a: "${text}"`, `? "${text}"\n: 1`])))).toEqual([]);
    expect(refused(["true", "false", "0", "5", "-5", "10", "1.0", "0.5", "-0.5", "0.1", "3.14", "-9007199254740991", "2027-01-01 report", "2027-01-01-x", "9007199254740991", "", "yes please", "nope", "v1", "1.2.3", "2027", "a:b"].map((text) => `a: ${text}`))).toEqual([]);
    expect(refused(["a: { on: [b] }", "on: b", "? on\n: b", "? on", "a: { on }", "a: { b }", "? on\n# c\n:\n  - b"])).toEqual([]);
  });

  it("SY-014 refuses the keys of the prototype and `null` at any depth", () => {
    expect(taken(["__proto__", "constructor", "prototype", '"null"'].flatMap((key) => [`${key}: 1`, `? ${key}`, `a:\n  b:\n    ${key}: 1`, `a:\n  - [ { ${key}: 1 } ]`]))).toEqual([]);
  });
  it("SY-014 control: the same words as values or in longer keys are read", () => {
    expect(refused(["a: [__proto__, constructor, prototype]\nconstructors: 1\nPrototype: 1"])).toEqual([]);
  });

  it("SY-029 refuses a comment behind something else on its line", () => {
    expect(taken(LATE)).toEqual([]);
  });
  it("SY-029 control: a comment on its own line, and a sign inside a text, are taken", () => {
    expect(refused(["# c\na: b", "a: b\n  # c\nc: d", "a: b#c", "a: 'b # c'", 'a: "b # c"', "a: ['x # y', b#c]", "a: b\n# c # d", "'a # b': c", 'a: "b \\" # c"', "a: 'it''s # c'", "a: |-\n  b # c", 'a: "\\x230-1;#"'])).toEqual([]);
  });

  it("SY-056 reads a front matter of the full size in a few seconds", () => {
    const salts = Array.from({ length: 60 }, (_, line) => `k${String(line)}: "${Array.from({ length: 1_900 }, (_item, index) => `#${String(line * 1_900 + index)}-`).join("")}"`).join("\n");
    const started = performance.now();
    expect(refused([salts, `a: [${"b,".repeat(400_000)}]`, `a: b${"\n".repeat(900_000)}`, `a:${"\n  -".repeat(200_000)}`, nested(60, "\n".repeat(900_000))])).toEqual([]);
    expect(refused([`a: 0.5${"0".repeat(1_000_000)}`])).toEqual([]);
    expect(taken([`a: ${"1".repeat(1_000_000)}x`, `a: 1${"0".repeat(1_000_000)}1`, `a: ${"1:".repeat(500_000)}x`, `a: "${"0".repeat(1_000_000)}`])).toEqual([]);
    expect(performance.now() - started).toBeLessThan(20_000);
  }, 60_000);
  it("SY-056 control: one character more than the size is refused at once", () => {
    const started = performance.now();
    expect(taken([`a: [${"b,".repeat(MAX_LENGTH / 2)}]`])).toEqual([]);
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it("SY-030 refuses a key that is no text", () => {
    expect(taken(["[a]: b", "{a: b}: c", "? [a]\n: b", "? - a\n: b", "? {a: b}\n# c\n: d", "5: a", "-1.5: a", "true: a", ": a", "? \n: a", "a: { [b]: c }", "a: [ { 5: c } ]", "a:\n  - [b]: c", "[a] : b", "a: { true: c }", "? 5", "? ", "? - b", "a: { 5 }", "a: { [b] }", "a: { ? , b: 'null' }", "a: { {b: c} }", "a: [ 5: c ]", "a: [ [b]: c ]", "a: { 5, b: '5' }"])).toEqual([]);
  });
  it("SY-030 control: words and quoted texts are keys", () => {
    expect(refused(['"5": a', '"true": b', '"": a', "a: [b]\nc: 5\nd:\ne: true", "a: { b: 5, c: [d], e: true }", "? a\n: b", "a:\n  - b: [c]\n    d: 1", "a: 5\n:b: 1", "a: true\n:b: 1", "a: [b]\n:b: c"])).toEqual([]);
  });
});
