import { sniffKind } from "@kaninabe/spec/syntax";
import { describe, expect, it } from "vitest";

const checks = (rest: string): string => sniffKind(`---\ndoc_type: role_spec\n${rest}\n---\n`, "docs/specs/loan.md").findings.map((finding) => finding.check).join();
const label = (code: number): string => `U+${code.toString(16).toUpperCase().padStart(4, "0")}`;
// As an escape in double quotes, so that the YAML itself stays readable.
const escaped = (code: number): string => (code > 0xffff ? `\\U${code.toString(16).padStart(8, "0")}` : `\\u${code.toString(16).padStart(4, "0")}`);

const PLACES: readonly ((inner: string) => string)[] = [
  (inner) => `a: "x${inner}y"`,
  (inner) => `"x${inner}y": 1`,
  (inner) => `a:\n  b:\n    - [ "x${inner}y" ]`,
  (inner) => `a:\n  b:\n    - { "x${inner}y": 1 }`,
];
const LINES: readonly ((inner: string) => string)[] = [(inner) => `# x${inner}y\na: 1`, (inner) => `a: x${inner}y`, (inner) => `a:${inner}1`];

// Both ends of every range, and each single character.
const FORBIDDEN = [
  0x00, 0x08, 0x0a, 0x0d, 0x1f, 0x7f, 0x85, 0x9f, 0x2028, 0x2029, 0x200e, 0x200f, 0x202a, 0x202e, 0x2060, 0x2061, 0x2065, 0x2066, 0x2069, 0x206a, 0xfeff,
  0xad, 0x34f, 0x61c, 0x180e, 0x200b, 0x200d, 0x2800, 0x3164, 0xd800, 0xdfff, 0xfe0f, 0xffa0, 0xfff9, 0xfffb, 0x1d173, 0xe0041, 0xe0100,
];
// The nearest neighbours outside the ranges.
const ALLOWED = [0x20, 0x7e, 0xa0, 0xae, 0x2010, 0x2027, 0x27ff, 0x2801, 0x202f, 0x205f, 0x2070, 0xfdff, 0xff00, 0x1d172, 0x1f600];

describe("the character gate", () => {
  it("SY-015 refuses each forbidden character that a key or a value holds", () => {
    expect(PLACES.flatMap((write) => FORBIDDEN.filter((code) => checks(write(escaped(code))) !== "SYN1").map(label))).toEqual([]);
  });
  it("SY-015 control: takes the nearest neighbours", () => {
    expect(PLACES.flatMap((write) => ALLOWED.filter((code) => checks(write(escaped(code))) !== "").map(label))).toEqual([]);
  });

  it("SY-016 takes U+0009 in a value", () => {
    expect(['a: "x\\ty"', 'a: "x\ty"', "a: x\ty", 'a:\n  - b: "\\t"'].filter((rest) => checks(rest) !== "")).toEqual([]);
  });
  it("SY-016 control: a line feed in its place is refused", () => {
    expect(checks('a: "x\\ny"')).toBe("SYN1");
  });

  it("SY-017 refuses a key of 257 code units", () => {
    expect([`${"k".repeat(257)}: 1`, `a:\n  b:\n    - ${"k".repeat(257)}: 1`, `${"\u{1F600}".repeat(128)}k: 1`].map(checks)).toEqual(["SYN1", "SYN1", "SYN1"]);
  });
  it("SY-017 control: takes one of 256", () => {
    expect([`${"k".repeat(256)}: 1`, `${"\u{1F600}".repeat(128)}: 1`].map(checks)).toEqual(["", ""]);
  });

  it("SY-018 refuses a value of 16,385 code units", () => {
    expect([`a: ${"v".repeat(16_385)}`, `a:\n  b:\n    - ${"v".repeat(16_385)}`, `a: ${"\u{1F600}".repeat(8_192)}v`].map(checks)).toEqual(["SYN1", "SYN1", "SYN1"]);
  });
  it("SY-018 control: takes one of 16,384", () => {
    expect([`a: ${"v".repeat(16_384)}`, `a: ${"\u{1F600}".repeat(8_192)}`].map(checks)).toEqual(["", ""]);
  });

  it("SY-028 refuses a letter that is written as two characters", () => {
    expect(["a: cafe\u0301", "cafe\u0301: 1", "a: [ cafe\u0301 ]"].map(checks)).toEqual(["SYN1", "SYN1", "SYN1"]);
  });
  it("SY-028 control: takes the one character", () => {
    expect(["a: caf\u00e9", "caf\u00e9: 1"].map(checks)).toEqual(["", ""]);
  });

  it("SY-032 refuses each forbidden character that stands in any line, a comment too", () => {
    const raw = FORBIDDEN.filter((code) => code !== 0x0a);
    expect(LINES.flatMap((write) => raw.filter((code) => checks(write(String.fromCodePoint(code))) !== "SYN1").map(label))).toEqual([]);
  });
  it("SY-032 control: takes a tab, and a CR at the end of a line", () => {
    expect(["# x\ty", "# x\r\na: 1\r"].map(checks)).toEqual(["", ""]);
  });
});
