import { checkId, findingsFor, sortFindings, type Finding, type FindingInput } from "@kaninabe/base/findings";
import { describe, expect, it } from "vitest";

const finding = (file: string, pointer: string, line: number, check: string, message: string): Finding =>
  findingsFor(checkId(check)).error({ message, at: { file, pointer, line }, fix: "f", subject: { kind: "file", id: file } });
const key = (f: Finding) => [f.at.file, f.at.pointer, f.at.line, f.check, f.message].join(" ");
const sorted = (findings: Finding[]) => sortFindings(findings).map(key);

/** A finding with one error input, changed by `more`; `at` is replaced whole. */
const made = (more: Partial<FindingInput> = {}) =>
  findingsFor(checkId("V1")).error({ message: "m", at: { file: "a", pointer: "p", line: 1 }, fix: "f", subject: { kind: "file", id: "a" }, ...more });
const at = (more: Omit<Finding["at"], "file">) => made({ at: { file: "a", ...more } });
/** Both input orders must give `expected`. */
const inOrder = (...expected: Finding[]) => {
  expect(sortFindings(expected)).toStrictEqual(expected);
  expect(sortFindings([...expected].reverse())).toStrictEqual(expected);
};
const orders = <T>(items: T[]): T[][] =>
  items.length <= 1 ? [items] : items.flatMap((head, i) => orders(items.filter((_, j) => j !== i)).map((rest) => [head, ...rest]));

describe("sortFindings", () => {
  it("DG-029 returns an empty array for an empty one", () => {
    expect(sortFindings([])).toStrictEqual([]);
  });

  it("DG-010 orders by file before every other key", () => {
    const first = finding("a", "p2", 2, "V2", "m2");
    const second = finding("b", "p1", 1, "V1", "m1");
    expect(sorted([second, first])).toEqual(["a p2 2 V2 m2", "b p1 1 V1 m1"]);
    expect(sorted([first, second])).toEqual(["a p2 2 V2 m2", "b p1 1 V1 m1"]);
  });

  it("DG-010 control: changing the file of the first finding moves it last", () => {
    const second = finding("b", "p1", 1, "V1", "m1");
    expect(sorted([finding("a", "p2", 2, "V2", "m2"), second])).toEqual(["a p2 2 V2 m2", "b p1 1 V1 m1"]);
    expect(sorted([finding("c", "p2", 2, "V2", "m2"), second])).toEqual(["b p1 1 V1 m1", "c p2 2 V2 m2"]);
  });

  it("DG-011 orders by pointer within one file, before line, check and message", () => {
    const first = finding("a", "p1", 2, "V2", "m2");
    const second = finding("a", "p2", 1, "V1", "m1");
    expect(sorted([second, first])).toEqual(["a p1 2 V2 m2", "a p2 1 V1 m1"]);
    expect(sorted([first, second])).toEqual(["a p1 2 V2 m2", "a p2 1 V1 m1"]);
  });

  it("DG-011 control: changing the pointer of the first finding moves it last", () => {
    const second = finding("a", "p2", 1, "V1", "m1");
    expect(sorted([finding("a", "p1", 2, "V2", "m2"), second])).toEqual(["a p1 2 V2 m2", "a p2 1 V1 m1"]);
    expect(sorted([finding("a", "p3", 2, "V2", "m2"), second])).toEqual(["a p2 1 V1 m1", "a p3 2 V2 m2"]);
  });

  it("DG-012 orders by line as a number, before check and message", () => {
    const first = finding("a", "p", 2, "V2", "m2");
    const second = finding("a", "p", 10, "V1", "m1");
    expect(sorted([second, first])).toEqual(["a p 2 V2 m2", "a p 10 V1 m1"]);
    expect(sorted([first, second])).toEqual(["a p 2 V2 m2", "a p 10 V1 m1"]);
  });

  it("DG-012 control: changing the line of the first finding moves it last", () => {
    const second = finding("a", "p", 10, "V1", "m1");
    expect(sorted([finding("a", "p", 2, "V2", "m2"), second])).toEqual(["a p 2 V2 m2", "a p 10 V1 m1"]);
    expect(sorted([finding("a", "p", 11, "V2", "m2"), second])).toEqual(["a p 10 V1 m1", "a p 11 V2 m2"]);
  });

  it("DG-013 orders by check within one line, before message", () => {
    const first = finding("a", "p", 1, "V1", "m2");
    const second = finding("a", "p", 1, "V2", "m1");
    expect(sorted([second, first])).toEqual(["a p 1 V1 m2", "a p 1 V2 m1"]);
    expect(sorted([first, second])).toEqual(["a p 1 V1 m2", "a p 1 V2 m1"]);
  });

  it("DG-013 control: changing the check of the first finding moves it last", () => {
    const second = finding("a", "p", 1, "V2", "m1");
    expect(sorted([finding("a", "p", 1, "V1", "m2"), second])).toEqual(["a p 1 V1 m2", "a p 1 V2 m1"]);
    expect(sorted([finding("a", "p", 1, "V3", "m2"), second])).toEqual(["a p 1 V2 m1", "a p 1 V3 m2"]);
  });

  it("DG-014 orders by message when the other keys are equal", () => {
    const first = finding("a", "p", 1, "V1", "m1");
    const second = finding("a", "p", 1, "V1", "m2");
    expect(sorted([second, first])).toEqual(["a p 1 V1 m1", "a p 1 V1 m2"]);
    expect(sorted([first, second])).toEqual(["a p 1 V1 m1", "a p 1 V1 m2"]);
  });

  it("DG-014 orders by message before the fields that are not sort keys", () => {
    inOrder(made({ message: "m1", fix: "z" }), made({ message: "m2", fix: "a" }));
  });

  it("DG-014 control: changing the message of the first finding moves it last", () => {
    const second = finding("a", "p", 1, "V1", "m2");
    expect(sorted([finding("a", "p", 1, "V1", "m1"), second])).toEqual(["a p 1 V1 m1", "a p 1 V1 m2"]);
    expect(sorted([finding("a", "p", 1, "V1", "m3"), second])).toEqual(["a p 1 V1 m2", "a p 1 V1 m3"]);
  });

  it("DG-015 leaves the given array as it was", () => {
    const given = [finding("b", "p", 1, "V1", "m"), finding("a", "p", 1, "V1", "m")];
    sortFindings(given);
    expect(given.map(key)).toEqual(["b p 1 V1 m", "a p 1 V1 m"]);
  });

  it("DG-015 control: the returned array has the order the given one does not", () => {
    const given = [finding("b", "p", 1, "V1", "m"), finding("a", "p", 1, "V1", "m")];
    expect(sorted(given)).toEqual(["a p 1 V1 m", "b p 1 V1 m"]);
    expect(given.map(key)).toEqual(["b p 1 V1 m", "a p 1 V1 m"]);
  });

  it("DG-025 puts a finding without a pointer before one with a pointer, whatever their lines", () => {
    inOrder(at({ line: 9 }), at({ pointer: "", line: 1 }), at({ pointer: "p", line: 1 }));
  });

  it("DG-025 control: giving the first finding a later pointer moves it last", () => {
    const second = at({ pointer: "p", line: 1 });
    inOrder(at({ line: 9 }), second);
    inOrder(second, at({ pointer: "q", line: 9 }));
  });

  it("DG-026 puts a finding without a line before one with a line, before check and message", () => {
    const without = made({ at: { file: "a", pointer: "p" }, message: "z" });
    inOrder(without, at({ pointer: "p", line: 1 }));
  });

  it("DG-026 control: giving the first finding a later line moves it last", () => {
    const second = at({ pointer: "p", line: 1 });
    inOrder(at({ pointer: "p" }), second);
    inOrder(second, at({ pointer: "p", line: 2 }));
  });

  it("DG-027 compares file, pointer, check and message by code unit, not as numbers or by a locale", () => {
    const file = (name: string) => made({ at: { file: name, pointer: "p", line: 1 } });
    inOrder(file("B"), file("a10"), file("a2"));
    inOrder(at({ pointer: "events[10]" }), at({ pointer: "events[2]" }));
    inOrder(finding("a", "p", 1, "V10", "m"), finding("a", "p", 1, "V2", "m"));
    inOrder(made({ message: "B" }), made({ message: "a" }));
    // Non-ASCII after ASCII; U+1F600 (first code unit D83D) before U+FF21.
    inOrder(file("z"), file("\u00E9"), file("\u{1F600}"), file("\uFF21"));
    inOrder(made({ message: "z" }), made({ message: "\u00E9" }));
    inOrder(at({ pointer: "z" }), at({ pointer: "\u00E9" }));
  });

  it("DG-027 control: changing the case of one message moves it", () => {
    inOrder(made({ message: "b" }), made({ message: "c" }));
    inOrder(made({ message: "C" }), made({ message: "b" }));
  });

  it("DG-028 orders findings equal in all five keys by their canonical JSON", () => {
    inOrder(made({ fix: "B" }), made({ fix: "a" }));
    // The printed texts differ first at the space and the closing quote, so the longer fix comes first.
    inOrder(made({ fix: "a b" }), made({ fix: "a" }));
    inOrder(made({ reason: "r" }), made());
    inOrder(made(), findingsFor(checkId("V1")).warning({ message: "m", at: { file: "a", pointer: "p", line: 1 }, fix: "f", subject: { kind: "file", id: "a" } }));
  });

  it("DG-028 compares the canonical JSON by code unit, not by code point", () => {
    // U+1F600 starts with the code unit D83D, so it comes before U+FF21.
    inOrder(made({ fix: "\u{1F600}" }), made({ fix: "\uFF21" }));
  });

  it("DG-028 control: changing the fix of the first finding moves it last", () => {
    const second = made({ fix: "b" });
    inOrder(made({ fix: "a" }), second);
    inOrder(second, made({ fix: "c" }));
  });

  it("DG-029 gives one order for every order of the input", () => {
    const expected = [at({}), at({ line: 1 }), at({ pointer: "p" }), made({ fix: "a" }), made({ fix: "b" })];
    for (const given of orders(expected)) expect(sortFindings(given)).toStrictEqual(expected);
  });

  it("DG-029 control: changing one finding changes its place in every order of the input", () => {
    const [first, second] = [made({ fix: "b" }), made({ fix: "c" })];
    for (const given of orders([first, second, made({ fix: "a" })])) expect(sortFindings(given)).toStrictEqual([made({ fix: "a" }), first, second]);
    for (const given of orders([first, second, made({ fix: "d" })])) expect(sortFindings(given)).toStrictEqual([first, second, made({ fix: "d" })]);
  });
});
