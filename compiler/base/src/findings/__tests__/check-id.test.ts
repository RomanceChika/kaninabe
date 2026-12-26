import { checkId } from "@kaninabe/base/findings";
import { describe, expect, it } from "vitest";

describe("checkId", () => {
  it("DG-001 returns a text of the grammar unchanged", () => {
    for (const text of ["V21", "SYN1", "MG4", "J2.closed", "A1.a_b", "V123", "V0", "V01"]) {
      expect(checkId(text)).toBe(text);
    }
  });

  it("DG-001 control: one lower-case letter in an accepted text stops it being returned", () => {
    expect(checkId("MG4")).toBe("MG4");
    expect(() => checkId("Mg4")).toThrow();
  });

  it("DG-002 throws on a text outside the grammar", () => {
    for (const [_label, text] of [
    ["an empty text", ""],
    ["no letter", "21"],
    ["no digit", "V"],
    ["four letters", "ABCD1"],
    ["a lower-case letter", "v21"],
    ["a hyphen", "M-CHANGED"],
    ["an empty suffix", "J2."],
    ["an upper-case suffix", "J2.Closed"],
    ["a digit in the suffix", "J2.a1"],
    ["two suffixes", "J2.a.b"],
    ["a leading space", " V21"],
    ["a trailing newline", "V21\n"],
    ["lower-case letters before a digit", "dg1"],
    ["a capital letter outside ASCII", "\u00C91"],
    ["a full-width digit", "V\uFF11"],
    ["a hyphen in the suffix", "J2.a-b"],
    ["a colon before the suffix", "J2:a"],
  ] as const) {
      expect(typeof checkId).toBe("function");
      expect(() => checkId(text)).toThrow();
    }
  });

  it("DG-002 control: the same text without the fourth letter does not throw", () => {
    expect(() => checkId("ABCD1")).toThrow();
    expect(checkId("ABC1")).toBe("ABC1");
  });

  it("DG-002 control: one digit in place of none does not throw", () => {
    expect(() => checkId("V")).toThrow();
    expect(checkId("V1")).toBe("V1");
  });
});
