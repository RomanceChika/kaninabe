import { parseWith, s, sniffKind, type KindId } from "@kaninabe/spec/syntax";
import { describe, expect, it } from "vitest";

const FILE = "docs/specs/loan.md";
const doc = (yaml: string): string => `---\n${yaml}\n---\n`;
const checks = (yaml: string): string => sniffKind(doc(yaml), FILE).findings.map((finding) => finding.check).join();
const notGiving = (check: string, yamls: readonly string[]): readonly string[] => yamls.filter((yaml) => checks(yaml) !== check);

const KIND_IDS: readonly KindId[] = [
  "product_roots", "directory_guide", "role_spec", "entity_spec", "state_spec", "access_spec", "invariant_spec", "action_spec",
  "query_spec", "usecase_spec", "data_table", "notification_spec", "job_spec", "auth_spec", "config_spec", "external_spec",
  "surface_spec", "guarantee_spec", "screen_spec", "chrome_spec", "ux_principles_spec", "design_token_spec",
];
const FORBIDDEN = /[\u0000-\u0008\u000A-\u001F\u007F-\u009F\u2028\u2029\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/u;

/** Refused texts, each with the text or the pointer that says where. */
const REFUSED: readonly (readonly [text: string, check: string, place: string])[] = [
  ["---js\ndoc_type: role_spec\n---\n", "SYN1", "Line 1:"],
  ["---\ndoc_type: role_spec\n", "SYN1", "Line 1:"],
  ["# a\n\nb \uD800\n", "SYN1", "Line 3:"],
  [doc("a: 1\nb: 2\nc: 'x"), "SYN1", "Line "],
  [doc("a: 1\na: 2"), "SYN1", "Line 3:"],
  [doc("a: 1\nb: yes"), "SYN1", "Line 3:"],
  [doc("a: 1\nb: !x c"), "SYN1", "Line 3:"],
  [`---\n${"#".repeat(1_048_577)}\n---\n`, "SYN1", "-"],
  [doc("- a"), "SYN1", "-"],
  [doc("a: 1\nb: c\n  d"), "SYN1", "Line 3:"],
  [doc(`a: [ x, ${"[".repeat(63)}b${"]".repeat(63)} ]`), "SYN1", `a[1]${"[0]".repeat(62)}`],
  [doc(`a: ${"[".repeat(300)}b${"]".repeat(300)}`), "SYN1", "Line 2:"],
  [doc("constructor: 1"), "SYN1", ""],
  [doc("a: { b: [ { __proto__: 1 } ] }"), "SYN1", "a.b[0]"],
  [doc('"x\\u202Ey": 1'), "SYN1", ""],
  [doc("a:\n  # b\n\n  !x c"), "SYN1", "Line 5:"],
  [doc("a: 1\n..."), "SYN1", "Line 3:"],
  [doc("a: 1\n5: b"), "SYN1", "Line 3:"],
  [doc("? [ 1,\n  2 ]\n: b"), "SYN1", "Line 2:"],
  [doc("a: 1\n# b\nc: 1 # d"), "SYN1", "Line 4:"],
  [doc("a: 1\n# b\u2060"), "SYN1", "Line 3:"],
  [doc('a:\n  - b: "\\u2028"'), "SYN1", "a[0].b"],
  [doc(`a:\n  b: [ x, cafe\u0301 ]`), "SYN1", "a.b[1]"],
  [doc('a: { b: { "x\\u202e": 1 } }'), "SYN1", "a.b"],
  [doc("id: loan"), "SYN2", "doc_type"],
  ["---\n---\n", "SYN2", "doc_type"],
  [doc("doc_type: 1"), "SYN2", "doc_type"],
  [doc("doc_type: term_ledger"), "SYN2", "doc_type"],
];

// Each text is refused, and carries a forbidden character where a finding could quote it.
const HOSTILE = [
  "---\u202Ejs\ndoc_type: role_spec\n---\n", doc('doc_type: role_spec\n"a\\u202Eb": 1'), doc('a: "\\u001b[31m"'), doc('doc_type: "term\\u2066ledger"'),
  doc('"\u202E": ['), doc("a: !x\u202E y"), doc("a: *x\u202E"), doc('"\u202E": 1\n"\u202E": 2'), doc('"\\u202E": 1\n"\\u202E": 2'), doc('a: { "\\u202E": { b: "\\u2028" } }'),
];

describe("the kind", () => {
  it("SY-019 gives each of the 22 kind ids as the value", () => {
    expect(KIND_IDS).toHaveLength(22);
    for (const id of KIND_IDS) expect(sniffKind(doc(`doc_type: ${id}`), FILE)).toEqual({ ok: true, value: id, findings: [] });
  });
  it("SY-019 control: an id with one letter more is no kind", () => {
    expect(notGiving("SYN2", KIND_IDS.map((id) => `doc_type: ${id}x`))).toEqual([]);
  });

  it("SY-020 gives SYN2 without doc_type", () => {
    expect(notGiving("SYN2", ["id: loan", "Doc_type: role_spec", "a:\n  doc_type: role_spec", "{}", "", "# doc_type: role_spec"])).toEqual([]);
    expect(sniffKind("---\n---\n", FILE).findings.map((finding) => finding.check)).toEqual(["SYN2"]);
  });
  it("SY-020 control: doc_type at the top is found, wherever it stands", () => {
    expect(notGiving("", ["a: 1\ndoc_type: role_spec", "# c\ndoc_type: role_spec"])).toEqual([]);
  });

  it("SY-021 gives SYN2 for a doc_type that is no text", () => {
    expect(notGiving("SYN2", ["", "1", "true", "[role_spec]", "{ role_spec: 1 }"].map((value) => `doc_type: ${value}`))).toEqual([]);
  });
  it("SY-021 control: the item out of its list is taken", () => {
    expect(checks("doc_type: role_spec")).toBe("");
  });

  it("SY-022 gives SYN2 for a text that is no kind id", () => {
    expect(notGiving("SYN2", ["term_ledger", "Role_spec", '"role_spec "', '" role_spec"', '""', "role-spec", "toString", "constructor", "__proto__"].map((value) => `doc_type: ${value}`))).toEqual([]);
  });
  it("SY-022 control: a kind id in its place is taken", () => {
    expect(checks('doc_type: "role_spec"')).toBe("");
  });

  it("SY-023 compares no other key with a schema", () => {
    expect(notGiving("", ["unknown_key: 1", "id: 1\nroles: not a list", "kind: term_ledger\ntype: entity_spec"].map((rest) => `doc_type: role_spec\n${rest}`))).toEqual([]);
  });
  it("SY-023 control: the same wrong value under doc_type is compared", () => {
    expect(checks("doc_type: 1\nid: role_spec")).toBe("SYN2");
  });
});

describe("a refusal", () => {
  it("SY-024 is one error on the file", () => {
    for (const [text, check] of REFUSED) {
      const result = sniffKind(text, "other/place.md");
      expect(result).not.toHaveProperty("value");
      expect([result.ok, ...result.findings.map((finding) => [finding.check, finding.severity, finding.at.file, finding.subject])]).toEqual([false, [check, "error", "other/place.md", { kind: "file", id: "other/place.md" }]]);
    }
  });
  it("SY-024 control: a text that is taken has no finding", () => {
    expect(sniffKind(doc("doc_type: role_spec"), FILE).findings).toEqual([]);
  });

  it("SY-025 says where: the line of the file, or the pointer of the value", () => {
    for (const [text, , place] of REFUSED) {
      const [finding] = sniffKind(text, FILE).findings;
      if (place === "-") expect([finding?.message.startsWith("Line"), finding?.at.pointer]).toEqual([false, undefined]);
      else if (place.startsWith("Line")) expect([finding?.message.startsWith(place), finding?.at.pointer]).toEqual([true, undefined]);
      else expect([finding?.message.startsWith("Line"), finding?.at.pointer]).toEqual([false, place]);
    }
  });
  it("SY-025 control: one line more moves the place by one", () => {
    expect(sniffKind(doc("z: 1\na: 1\nb: yes"), FILE).findings[0]?.message).toMatch(/^Line 4:/u);
  });

  it("SY-026 quotes no forbidden character", () => {
    for (const text of HOSTILE) {
      const { findings } = sniffKind(text, FILE);
      expect(findings).toHaveLength(1);
      expect(findings.flatMap(({ message, fix, at }) => [message, fix, at.pointer ?? ""]).filter((shown) => FORBIDDEN.test(shown))).toEqual([]);
    }
  });
  it("SY-026 control: the texts do carry one", () => {
    expect(HOSTILE.filter((text) => !FORBIDDEN.test(text) && !/\\u(?:202E|001b|2066|2028)/u.test(text))).toEqual([]);
  });

  it("SY-027 comes back for every text: nothing is thrown", () => {
    const texts = ["", "\uFEFF", "---", "---\u0000", doc("\uD800: \uDFFF"), doc(`a: ${"[".repeat(100_000)}`), doc("? [a, b]\n: c"), doc("&m { a: *m }"), `---${"x".repeat(2_000_000)}`, doc("%TAG ! x\n--- a"), doc("a: |9\n b")];
    for (const text of texts) expect([typeof sniffKind(text, FILE).ok, typeof parseWith(s.object({ a: s.map(s.text("a text")) }), text, FILE).ok]).toEqual(["boolean", "boolean"]);
  });
  it("SY-027 control: closing a bracket changes the result, not whether one comes back", () => {
    expect([sniffKind(doc("doc_type: role_spec\na: [["), FILE).ok, sniffKind(doc("doc_type: role_spec\na: [[]]"), FILE).ok]).toEqual([false, true]);
  });
});
