import { relPath, treeOf, type RelPath } from "@kaninabe/base/artifact";
import { describe, expect, it } from "vitest";

const path = (text: string): RelPath => {
  const made = relPath(text);
  if (made === null) throw new Error(`not a RelPath: ${text}`);
  return made;
};

describe("treeOf", () => {
  it("AR-004 list returns the files under a directory at any depth, and no neighbour with the same start", () => {
    const tree = treeOf({ "docs/a": "1", "docs/sub/deep/b": "2", "docsx/c": "3", docs2: "4", "e/docs/f": "5" });
    expect(tree.list(path("docs"))).toEqual(["docs/a", "docs/sub/deep/b"]);
  });

  it("AR-004 control: moving one file out of the directory takes it off the list", () => {
    expect(treeOf({ "docs/a": "1", "docs/b": "2" }).list(path("docs"))).toEqual(["docs/a", "docs/b"]);
    expect(treeOf({ "docs/a": "1", "other/b": "2" }).list(path("docs"))).toEqual(["docs/a"]);
  });

  it("AR-005 list sorts by code unit, not by the order of the record or of a locale", () => {
    const tree = treeOf({ "d/b": "", "d/a": "", "d/_": "", "d/B": "", "d/a10": "", "d/a2": "" });
    expect(tree.list(path("d"))).toEqual(["d/B", "d/_", "d/a", "d/a10", "d/a2", "d/b"]);
  });

  it("AR-005 list puts non-ASCII names after ASCII ones, by code unit and not by code point", () => {
    const tree = treeOf({ "d/\uFF21": "", "d/\u{1F600}": "", "d/\u00E9": "", "d/z": "" });
    expect(tree.list(path("d"))).toEqual(["d/z", "d/\u00E9", "d/\u{1F600}", "d/\uFF21"]);
  });

  it("AR-005 control: changing the case of one name moves it", () => {
    expect(treeOf({ "d/c": "", "d/b": "" }).list(path("d"))).toEqual(["d/b", "d/c"]);
    expect(treeOf({ "d/C": "", "d/b": "" }).list(path("d"))).toEqual(["d/C", "d/b"]);
  });

  it("AR-006 list returns an empty list for a missing directory", () => {
    expect(treeOf({ "docs/a": "1" }).list(path("none"))).toEqual([]);
    expect(treeOf({}).list(path("docs"))).toEqual([]);
  });

  it("AR-006 control: a file under the missing directory makes the list hold it", () => {
    expect(treeOf({ "docs/a": "1" }).list(path("none"))).toEqual([]);
    expect(treeOf({ "none/a": "1" }).list(path("none"))).toEqual(["none/a"]);
  });

  it("AR-007 read returns the content of a file, an empty one too, and null for a missing file", () => {
    const tree = treeOf({ "docs/a": "text\n", "docs/empty": "" });
    expect(tree.read(path("docs/a"))).toBe("text\n");
    expect(tree.read(path("docs/empty"))).toBe("");
    expect(tree.read(path("docs/b"))).toBeNull();
  });

  it("AR-007 control: taking the file out of the record makes read return null", () => {
    expect(treeOf({ "docs/a": "1" }).read(path("docs/a"))).toBe("1");
    expect(treeOf({}).read(path("docs/a"))).toBeNull();
  });

  it("AR-008 has is true for a file, an empty one too, and false for a missing file", () => {
    const tree = treeOf({ "docs/a": "1", "docs/empty": "" });
    expect(tree.has(path("docs/a"))).toBe(true);
    expect(tree.has(path("docs/empty"))).toBe(true);
    expect(tree.has(path("docs/b"))).toBe(false);
  });

  it("AR-008 control: taking the file out of the record makes has false", () => {
    expect(treeOf({ "docs/a": "1" }).has(path("docs/a"))).toBe(true);
    expect(treeOf({}).has(path("docs/a"))).toBe(false);
  });

  it("AR-009 keeps its files when the given record is changed, added to and deleted from", () => {
    const files: Record<string, string> = { "docs/a": "1", "docs/b": "2" };
    const tree = treeOf(files);
    files["docs/a"] = "changed";
    files["docs/c"] = "3";
    delete files["docs/b"];
    expect(tree.list(path("docs"))).toEqual(["docs/a", "docs/b"]);
    expect(tree.read(path("docs/a"))).toBe("1");
    expect(tree.read(path("docs/b"))).toBe("2");
    expect(tree.has(path("docs/c"))).toBe(false);
  });

  it("AR-009 control: a tree built after the change shows the change", () => {
    const files: Record<string, string> = { "docs/a": "1" };
    const before = treeOf(files);
    files["docs/a"] = "changed";
    expect(before.read(path("docs/a"))).toBe("1");
    expect(treeOf(files).read(path("docs/a"))).toBe("changed");
  });

  it("AR-010 has nothing in unreadable", () => {
    expect(treeOf({ "docs/a": "1" }).unreadable).toEqual([]);
    expect(treeOf({}).unreadable).toEqual([]);
  });

  it("AR-010 control: a missing file is reported by read, not in unreadable", () => {
    const tree = treeOf({ "docs/a": "1" });
    expect(tree.read(path("docs/b"))).toBeNull();
    expect(tree.unreadable).toEqual([]);
  });

  it("AR-017 list returns an empty list for the path of a file", () => {
    expect(treeOf({ "docs/a": "1", "docs/ab": "2" }).list(path("docs/a"))).toEqual([]);
  });

  it("AR-017 control: a file under that path makes the list hold it", () => {
    expect(treeOf({ "docs/a": "1" }).list(path("docs/a"))).toEqual([]);
    expect(treeOf({ "docs/a/b": "1" }).list(path("docs/a"))).toEqual(["docs/a/b"]);
  });

  it("AR-018 read returns null for the path of a folder", () => {
    const tree = treeOf({ "docs/sub/a": "1" });
    expect(tree.read(path("docs"))).toBeNull();
    expect(tree.read(path("docs/sub"))).toBeNull();
  });

  it("AR-018 control: a file in place of the folder is read", () => {
    expect(treeOf({ "docs/sub/a": "1" }).read(path("docs/sub"))).toBeNull();
    expect(treeOf({ "docs/sub": "1" }).read(path("docs/sub"))).toBe("1");
  });

  it("AR-019 has is false for the path of a folder", () => {
    const tree = treeOf({ "docs/sub/a": "1" });
    expect(tree.has(path("docs"))).toBe(false);
    expect(tree.has(path("docs/sub"))).toBe(false);
  });

  it("AR-019 control: a file in place of the folder is there", () => {
    expect(treeOf({ "docs/sub/a": "1" }).has(path("docs/sub"))).toBe(false);
    expect(treeOf({ "docs/sub": "1" }).has(path("docs/sub"))).toBe(true);
  });

  it("AR-020 throws on a key that relPath refuses", () => {
    for (const key of ["", "/a", "a/", "a\\b", "./a", "a//b", "a/../b"]) {
      expect(typeof treeOf).toBe("function");
      expect(() => treeOf({ "docs/a": "1", [key]: "2" })).toThrow();
    }
  });

  it("AR-020 control: two dots inside a name are taken, and as a segment they throw", () => {
    expect(treeOf({ "a..b": "1" }).read(path("a..b"))).toBe("1");
    expect(() => treeOf({ "a/../b": "1" })).toThrow();
  });

  it("AR-020 throws on a key with a control character, a blank segment or a drive letter", () => {
    for (const key of ["a\u0000b", "a\nb", "a/ /b", "C:/x", "a\u2028b"]) {
      expect(typeof treeOf).toBe("function");
      expect(() => treeOf({ [key]: "1" })).toThrow();
    }
  });

  it("AR-025 throws when a key is also a folder of another key", () => {
    for (const files of [
    { a: "x", "a/b": "y" },
    { "a/b": "y", a: "x" },
    { "d/a": "x", "d/a/b/c": "y" },
    { "d/a/b": "y", d: "x" },
    { a: "x", "a-b": "z", "a/b": "y" },
  ]) {
      expect(typeof treeOf).toBe("function");
      expect(() => treeOf(files)).toThrow();
    }
  });

  it("AR-025 control: a key that only starts with the same letters is taken", () => {
    const tree = treeOf({ a: "x", "ab/b": "y" });
    expect(tree.read(path("a"))).toBe("x");
    expect(tree.read(path("ab/b"))).toBe("y");
    expect(() => treeOf({ a: "x", "a/b": "y" })).toThrow();
  });

  const inherited = ["constructor", "toString", "hasOwnProperty", "__proto__", "valueOf"];

  it("AR-028 has no file or folder of an inherited name that the record does not name", () => {
    for (const name of inherited) {
      for (const tree of [treeOf({}), treeOf({ "docs/a": "1" })]) {
        expect(tree.has(path(name))).toBe(false);
        expect(tree.read(path(name))).toBeNull();
        expect(tree.list(path(name))).toEqual([]);
        expect(tree.has(path(`docs/${name}`))).toBe(false);
        expect(tree.read(path(`docs/${name}`))).toBeNull();
      }
      const holder: Record<string, string> = Object.create({ [name]: "inherited" });
      expect(treeOf(holder).has(path(name))).toBe(false);
      expect(treeOf(holder).read(path(name))).toBeNull();
    }
  });

  it("AR-028 control: a key of the record with that name is there", () => {
    expect(treeOf({}).has(path("constructor"))).toBe(false);
    expect(treeOf({ constructor: "1" }).has(path("constructor"))).toBe(true);
  });

  it("AR-029 takes an own key of an inherited name as a file and as a folder", () => {
    for (const name of inherited) {
      // A computed key makes an own property, also for __proto__.
      const file = treeOf({ [name]: "1" });
      expect(file.has(path(name))).toBe(true);
      expect(file.read(path(name))).toBe("1");
      const folder = treeOf({ [`${name}/a`]: "2" });
      expect(folder.list(path(name))).toEqual([`${name}/a`]);
      expect(folder.read(path(`${name}/a`))).toBe("2");
    }
  });

  it("AR-029 control: under another name the same file is not found by that name", () => {
    expect(treeOf({ ["__proto__"]: "1" }).read(path("__proto__"))).toBe("1");
    expect(treeOf({ proto: "1" }).read(path("__proto__"))).toBeNull();
  });

  it("AR-031 read returns CRLF and a leading BOM as the record gives them", () => {
    for (const content of ["a\r\nb\r\n", "\uFEFFa", "a\r", "e\u0301", " a \n"]) {
      expect(treeOf({ "docs/a": content }).read(path("docs/a"))).toBe(content);
    }
  });

  it("AR-031 control: the same content with LF and no BOM reads differently", () => {
    expect(treeOf({ "docs/a": "\uFEFFa\r\n" }).read(path("docs/a"))).toBe("\uFEFFa\r\n");
    expect(treeOf({ "docs/a": "a\n" }).read(path("docs/a"))).toBe("a\n");
  });

  it("AR-032 keeps the normalisation form of a path", () => {
    const [nfc, nfd] = ["d\u00E9/\u00E9", "de\u0301/e\u0301"];
    for (const [key, other] of [[nfc, nfd], [nfd, nfc]] as const) {
      expect(relPath(key)).toBe(key);
      const tree = treeOf({ [key]: "1" });
      const dir = path(key.slice(0, key.indexOf("/")));
      expect(tree.list(dir)).toEqual([key]);
      expect(tree.read(path(key))).toBe("1");
      expect(tree.has(path(other))).toBe(false);
      expect(tree.read(path(other))).toBeNull();
      expect(tree.list(path(other.slice(0, other.indexOf("/"))))).toEqual([]);
    }
  });

  it("AR-032 control: both spellings in one record are two files", () => {
    const tree = treeOf({ "d/\u00E9": "1", "d/e\u0301": "2" });
    expect(tree.list(path("d"))).toEqual(["d/e\u0301", "d/\u00E9"]);
    expect(tree.read(path("d/\u00E9"))).toBe("1");
    expect(tree.read(path("d/e\u0301"))).toBe("2");
  });
});
