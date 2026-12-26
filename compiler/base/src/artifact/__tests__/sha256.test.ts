import { sha256Of } from "@kaninabe/base/artifact";
import { describe, expect, it } from "vitest";

// Known SHA-256 values of the UTF-8 bytes, taken from `sha256sum`.
const EMPTY = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const ABC = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
const COMPOSED = "4a99557e4033c3539de2eb65472017cad5f9557f7a0625a09f1c3f6e2ba69c4c";
const DECOMPOSED = "bf12767b0f2a56b2190075bae8169f656e3ce8d6357d4aff184bc6c7ea48f9f6";
const JAPANESE = "e0ffaec4a90119308a0b4d278fb4520b189f071a98daf15ea8a5a59b432a55e0";

const ABC_LINE = "edeaaff3f1774ad2888673770c6d64097e391bc362d7d6fb34982ddf0efd18cb";
const PADDED = "08c608430479b1198d9b9816f1997a4370fa36f3759ddb0cf42f6dcda1371dc0";
const BOM = "1c28dc3f1f804a1ad9c9b4b4cf5e2658d16ad4ed08e3020d04a8d2865018947c";

describe("sha256Of", () => {
  it("AR-026 returns the known value of the UTF-8 bytes", () => {
    for (const [text, hash] of [
    ["", EMPTY],
    ["abc", ABC],
    // Nothing is trimmed or normalised: the line break, the spaces and the BOM are bytes like any other.
    ["abc\n", ABC_LINE],
    [" abc\r\n", PADDED],
    ["\uFEFFabc", BOM],
    ["\u00E9", COMPOSED],
    ["\u56F3\u66F8\u9928 \u{1F3B5}", JAPANESE],
  ] as const) {
      expect(sha256Of(text)).toBe(hash);
    }
  });

  it("AR-026 control: one other character, or the same look with other code points, gives another value", () => {
    expect(sha256Of("abc")).toBe(ABC);
    expect(sha256Of("abd")).not.toBe(ABC);
    expect(sha256Of("\u00E9")).toBe(COMPOSED);
    expect(sha256Of("e\u0301")).toBe(DECOMPOSED);
  });

  it("AR-027 throws on a lone surrogate", () => {
    for (const text of ["\uD800", "\uDC00", "a\uD83Db", "\uDE00\uD83D", "ok\uD83D"]) {
      expect(typeof sha256Of).toBe("function");
      expect(() => sha256Of(text)).toThrow();
    }
  });

  it("AR-027 control: the two halves in order are one character and are hashed", () => {
    expect(() => sha256Of("\uD83D")).toThrow();
    expect(sha256Of("\uD83D\uDE00")).toMatch(/^[0-9a-f]{64}$/);
  });
});
