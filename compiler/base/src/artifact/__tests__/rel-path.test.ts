import { relPath } from "@kaninabe/base/artifact";
import { describe, expect, it } from "vitest";

describe("relPath", () => {
  it("AR-001 returns a relative path unchanged", () => {
    for (const text of ["a", "a.yaml", "docs/specs/loan.yaml"]) {
      expect(relPath(text)).toBe(text);
    }
  });

  it("AR-001 control: a leading slash stops the text being returned", () => {
    expect(relPath("docs/a")).toBe("docs/a");
    expect(relPath("/docs/a")).toBeNull();
  });

  it("AR-002 returns null for a leading slash", () => {
    for (const text of ["/a", "/docs/specs/loan.yaml"]) {
      expect(relPath(text)).toBeNull();
    }
  });

  it("AR-002 control: the same text without its leading slash is taken", () => {
    expect(relPath("/a")).toBeNull();
    expect(relPath("a")).toBe("a");
  });

  it("AR-003 returns null for a segment of two dots", () => {
    for (const text of ["..", "../a", "a/..", "a/../b"]) {
      expect(relPath(text)).toBeNull();
    }
  });

  it("AR-003 control: a name in place of the two dots is taken", () => {
    expect(relPath("a/../b")).toBeNull();
    expect(relPath("a/c/b")).toBe("a/c/b");
  });

  it("AR-011 returns null for the empty string", () => {
    for (const text of [""]) {
      expect(relPath(text)).toBeNull();
    }
  });

  it("AR-011 control: one character in place of nothing is taken", () => {
    expect(relPath("a")).toBe("a");
    expect(relPath("")).toBeNull();
  });

  it("AR-012 returns null for a trailing slash", () => {
    for (const text of ["a/", "docs/specs/"]) {
      expect(relPath(text)).toBeNull();
    }
  });

  it("AR-012 control: the same text without its trailing slash is taken", () => {
    expect(relPath("docs/a")).toBe("docs/a");
    expect(relPath("docs/a/")).toBeNull();
  });

  it("AR-013 returns null for a backslash", () => {
    for (const text of ["a\\b", "\\a", "a\\", "docs\\specs/loan.yaml"]) {
      expect(relPath(text)).toBeNull();
    }
  });

  it("AR-013 control: a slash in place of the backslash is taken", () => {
    expect(relPath("a/b")).toBe("a/b");
    expect(relPath("a\\b")).toBeNull();
  });

  it("AR-014 returns null for a segment of one dot", () => {
    for (const text of [".", "./a", "a/.", "a/./b"]) {
      expect(relPath(text)).toBeNull();
    }
  });

  it("AR-014 control: a name in place of the single dot is taken", () => {
    expect(relPath("a/.c/b")).toBe("a/.c/b");
    expect(relPath("a/./b")).toBeNull();
  });

  it("AR-015 returns null for two slashes in a row", () => {
    for (const text of ["a//b", "docs//specs/loan.yaml"]) {
      expect(relPath(text)).toBeNull();
    }
  });

  it("AR-015 control: one slash in place of two is taken", () => {
    expect(relPath("a/b")).toBe("a/b");
    expect(relPath("a//b")).toBeNull();
  });

  it("AR-016 returns two dots inside a name unchanged", () => {
    for (const text of ["a..b", "..a", "a..", "...", "docs/a..b/c", ".githooks/pre-commit"]) {
      expect(relPath(text)).toBe(text);
    }
  });

  it("AR-016 control: splitting the name at its dots into a segment stops it being taken", () => {
    expect(relPath("a..b")).toBe("a..b");
    expect(relPath("a/../b")).toBeNull();
  });

  const controls = [...Array.from({ length: 32 }, (_, code) => code), 0x7f];

  it("AR-021 returns null for a path with a control character", () => {
    for (const code of controls) {
      const char = String.fromCharCode(code);
      for (const text of [`a${char}b`, `${char}a`, `a${char}`, `d/a${char}b/c`, char]) expect(relPath(text)).toBeNull();
    }
  });

  it("AR-021 control: an ordinary character in place of the control character is taken", () => {
    expect(relPath("a\u0000b")).toBeNull();
    expect(relPath("a0b")).toBe("a0b");
    // The neighbours of the two ranges. U+0020 is a space inside a name.
    for (const text of ["a b", "a~b", "a\u0080b"]) expect(relPath(text)).toBe(text);
  });

  it("AR-022 returns null for a path with U+0085, U+2028 or U+2029", () => {
    for (const char of ["\u0085", "\u2028", "\u2029"]) {
      for (const text of [`a${char}b`, `${char}a`, `a${char}`, `d/a${char}b/c`]) expect(relPath(text)).toBeNull();
    }
  });

  it("AR-022 control: the code points beside them are taken", () => {
    expect(relPath("a\u0085b")).toBeNull();
    for (const text of ["a\u0084b", "a\u0086b", "a\u2027b", "a\u202Ab"]) expect(relPath(text)).toBe(text);
  });

  it("AR-023 returns null for a segment of white space only", () => {
    for (const text of [
    " ",
    "  ",
    "a/ /b",
    " /a",
    "a/ ",
    "a/\u00A0/b",
    "\u3000",
    "a/\u3000/b",
    "a/\u1680",
    "a/\u2000\u200A",
    "a/\u202F",
    "a/\u205F",
    "a/\uFEFF",
    "a/ \u3000\u00A0",
  ]) {
      expect(relPath(text)).toBeNull();
    }
  });

  it("AR-023 control: one more character in the blank segment is taken", () => {
    expect(relPath("a/ /b")).toBeNull();
    for (const text of ["a/ c/b", " a", "a ", "a/\u3000c", "a/\u200B/b"]) expect(relPath(text)).toBe(text);
  });

  it("AR-024 returns null for a first segment of one letter and a colon", () => {
    for (const text of ["C:", "C:/x", "c:/x", "Z:/a/b", "a:"]) {
      expect(relPath(text)).toBeNull();
    }
  });

  it("AR-024 control: each near miss is taken", () => {
    for (const text of ["CC:/x", "C:x/y", "a/b:c", "a/C:", "a/C:/x", "1:/x", "_:/x", "\u00E9:/x", ":/x", "C/x", "x:y"]) {
      expect(relPath("C:/x")).toBeNull();
      expect(relPath(text)).toBe(text);
    }
  });

  it("AR-030 returns null for a path with an unpaired surrogate", () => {
    for (const text of ["\uD800", "\uDC00", "a\uD83Db", "d/a\uDE00", "\uDE00\uD83D/a", "a/b\uD83D"]) {
      expect(relPath(text)).toBeNull();
    }
  });

  it("AR-030 control: the two halves in order are one character and are taken", () => {
    expect(relPath("a/\uD83D")).toBeNull();
    expect(relPath("a/\uD83D\uDE00")).toBe("a/\uD83D\uDE00");
  });
});
