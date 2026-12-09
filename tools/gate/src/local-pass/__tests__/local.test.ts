import { mkdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { localOf, repos } from "./support.ts";

const make = repos();

describe("the real interface to the outside (ST-26, 4.3)", () => {
  it("reads a file that is there, gives undefined for one that is not, and throws for any other failure", () => {
    const repo = make();
    repo.commit({ "a.txt": "text\n" }, "a");
    const local = localOf(repo);
    expect(local.read("a.txt")).toBe("text\n");
    expect(local.read("missing.txt")).toBeUndefined();
    mkdirSync(path.join(repo.dir, "folder"));
    expect(() => local.read("folder")).toThrow();
  });
  it("replaces a file by a temporary file beside it, making the folder, and removes a file that may be missing", () => {
    const repo = make();
    const local = localOf(repo);
    local.replace("new/folder/f.txt", "one\n");
    local.replace("new/folder/f.txt", "two\n");
    expect(local.read("new/folder/f.txt")).toBe("two\n");
    local.remove("new/folder/f.txt");
    local.remove("new/folder/f.txt");
    expect(local.read("new/folder/f.txt")).toBeUndefined();
  });
  it("gitPlain gives its standard input to git", () => {
    const repo = make();
    repo.commit({ ".gitignore": "x\n" }, "a");
    const out = localOf(repo).gitPlain(["check-ignore", "-v", "-z", "--stdin"], Buffer.from("x\0"));
    expect(out).toMatchObject({ kind: "done", status: 0 });
  });
});
