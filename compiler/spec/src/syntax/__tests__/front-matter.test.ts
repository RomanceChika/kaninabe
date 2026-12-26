import { sniffKind } from "@kaninabe/spec/syntax";
import { describe, expect, it } from "vitest";

const FILE = "docs/specs/loan.md";
const DOC = "---\ndoc_type: role_spec\n---\n";

/** The value, or the check ids. */
const read = (text: string): unknown => {
  const result = sniffKind(text, FILE);
  return result.ok ? result.value : result.findings.map((finding) => finding.check).join();
};
/** The texts that are not read as `expected`: a test asks for none. */
const others = (expected: unknown, texts: readonly string[]): readonly string[] => texts.filter((text) => read(text) !== expected);

describe("where the front matter is", () => {
  it("SY-001 gives null for a text whose first line does not start with three dashes", () => {
    expect(others(null, ["", "# Loan\n", `\n${DOC}`, ` ${DOC}`, "--\ndoc_type: role_spec\n--\n"])).toEqual([]);
    expect(sniffKind("# Loan\n", FILE)).toEqual({ ok: true, value: null, findings: [] });
  });
  it("SY-001 control: the same front matter on the first line is read", () => {
    expect(read(DOC)).toBe("role_spec");
  });

  it("SY-002 opens no front matter with four dashes", () => {
    expect(others(null, ["----", "-----", "---- x"].map((line) => `${line}\ndoc_type: role_spec\n---\n`))).toEqual([]);
  });
  it("SY-002 control: one dash less opens it", () => {
    expect(read(`---\ndoc_type: role_spec\n---\n`)).toBe("role_spec");
  });

  it("SY-003 skips one U+FEFF before the opening line", () => {
    expect(read(`\uFEFF${DOC}`)).toBe("role_spec");
  });
  it("SY-003 control: a second U+FEFF is not skipped", () => {
    expect(read(`\uFEFF\uFEFF${DOC}`)).toBeNull();
  });

  it("SY-004 takes blanks behind the dashes, and CR LF", () => {
    expect(others("role_spec", ["--- \ndoc_type: role_spec\n---\n", "---\t \t\ndoc_type: role_spec\n---\n", "---\r\ndoc_type: role_spec\r\n---\r\n", "--- \r\ndoc_type: role_spec\r\n---\r\n"])).toEqual([]);
  });
  it("SY-004 control: a CR in the middle of a line is refused", () => {
    expect(read("---\ndoc_type: role_spec\ra: b\n---\n")).toBe("SYN1");
  });

  it("SY-005 refuses an opening line with something else behind the dashes", () => {
    expect(others("SYN1", ["---js", "--- yaml", "--- # note", "---x", "---\u00A0"].map((line) => `${line}\ndoc_type: role_spec\n---\n`))).toEqual([]);
  });
  it("SY-005 control: the bare line is taken", () => {
    expect(read(DOC)).toBe("role_spec");
  });

  it("SY-006 reads nothing after the closing line", () => {
    expect(others("role_spec", [`${DOC}a: [\n`, `${DOC}doc_type: entity_spec\n---\n`, `${DOC}__proto__: !custom "\u2028"\n`, "---\ndoc_type: role_spec\n--- \t\na: [\n", "---\ndoc_type: role_spec\n---\r\na: [\n"])).toEqual([]);
    expect(read("---\nid: a\n---\ndoc_type: role_spec\n")).toBe("SYN2");
  });
  it("SY-006 control: the same broken line before the closing line is read", () => {
    expect(read("---\ndoc_type: role_spec\na: [\n---\n")).toBe("SYN1");
  });

  it("SY-007 refuses a front matter with no closing line", () => {
    expect(others("SYN1", ["---", "---\n", "---\ndoc_type: role_spec\n", "---\ndoc_type: role_spec\nid: a\n ---\n", "---\ndoc_type: role_spec\n--- x\n", "---\ndoc_type: role_spec\n----\n", "---\ndoc_type: role_spec\n---\u00A0\n"])).toEqual([]);
  });
  it("SY-007 control: the closing line makes the same text readable, at the end of the text too", () => {
    expect(read("---\ndoc_type: role_spec\n---")).toBe("role_spec");
  });

  it("SY-031 refuses half of a surrogate pair anywhere in the text", () => {
    expect(others("SYN1", ["\uD800", "# \uDC00\n", `${DOC}\uD83D`, `${DOC}\uDE00\uD83D`, `---\ndoc_type: role_spec\n# \uD83D\n---\n`, `\uFEFF${DOC}x\uDFFF`])).toEqual([]);
  });
  it("SY-031 control: the whole pair is taken", () => {
    expect(read(`${DOC}\uD83D\uDE00`)).toBe("role_spec");
    expect(read("\uD83D\uDE00")).toBeNull();
  });
});
