import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { localOf, repos } from "./support.ts";

const make = repos();
const at = (dir: string, file: string): string => path.join(dir, file);

describe("the real interface to the outside (ST-26a, 4.3)", () => {
  it("replaces a file by a temporary file beside it, making the folder, and removes a file that may be missing", () => {
    const repo = make();
    const local = localOf(repo);
    local.replace("new/folder/f.txt", "one\n");
    local.replace("new/folder/f.txt", "two\n");
    expect(readFileSync(at(repo.dir, "new/folder/f.txt"), "utf8")).toBe("two\n");
    expect(readdirSync(at(repo.dir, "new/folder"))).toEqual(["f.txt"]);
    local.remove("new/folder/f.txt");
    local.remove("new/folder/f.txt");
    expect(existsSync(at(repo.dir, "new/folder/f.txt"))).toBe(false);
  });
  it("reads a file that is there, gives undefined for one that is not, and throws for any other failure", () => {
    const repo = make();
    const local = localOf(repo);
    writeFileSync(at(repo.dir, "a.txt"), "text\n");
    expect(local.read("a.txt")).toBe("text\n");
    expect(local.read("missing.txt")).toBeUndefined();
    mkdirSync(at(repo.dir, "folder"));
    expect(() => local.read("folder")).toThrow();
  });
  it("lock creates an empty file once, making its folder: true the first time, false when it is there", () => {
    const repo = make();
    const local = localOf(repo);
    expect(local.lock("deep/er/lock")).toBe(true);
    expect(readFileSync(at(repo.dir, "deep/er/lock"), "utf8")).toBe("");
    writeFileSync(at(repo.dir, "deep/er/lock"), "kept\n");
    expect(local.lock("deep/er/lock")).toBe(false);
    expect(readFileSync(at(repo.dir, "deep/er/lock"), "utf8")).toBe("kept\n");
  });
  it("lock throws when the place of its folder is a file", () => {
    const repo = make();
    writeFileSync(at(repo.dir, "plain"), "x\n");
    expect(() => localOf(repo).lock("plain/lock")).toThrow();
  });
  it("lock throws when the file cannot be created for another reason than that it is there (a name that is too long)", () => {
    const repo = make();
    expect(() => localOf(repo).lock(`deep/${"x".repeat(300)}`)).toThrow();
  });
  it("gitPlain gives its standard input to git", () => {
    const repo = make();
    repo.commit({ ".gitignore": "x\n" }, "a");
    const out = localOf(repo).gitPlain(["check-ignore", "-v", "-z", "--stdin"], Buffer.from("x\0"));
    expect(out).toMatchObject({ kind: "done", status: 0 });
  });
});
