import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nodeIo } from "../node-io.ts";

let root = "";

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "arch-io-"));
  execFileSync("git", ["init", "-q"], { cwd: root });
  mkdirSync(path.join(root, "a"));
  writeFileSync(path.join(root, "a", "one.ts"), "export {};\n");
  writeFileSync(path.join(root, "two.md"), "# two\n");
  writeFileSync(path.join(root, "untracked.md"), "x\n");
  execFileSync("git", ["add", "a/one.ts", "two.md"], { cwd: root });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe("nodeIo", () => {
  it("lists the tracked files only", () => {
    expect(nodeIo(root).tracked().sort()).toEqual(["a/one.ts", "two.md"]);
  });

  it("reads a file, and answers undefined for a file that is not there", () => {
    const io = nodeIo(root);
    expect(io.read("two.md")).toBe("# two\n");
    expect(io.read("missing.md")).toBeUndefined();
  });

  it("writes a file and makes the folders on the way", () => {
    nodeIo(root).write("deep/er/file.json", "{}\n");
    expect(readFileSync(path.join(root, "deep", "er", "file.json"), "utf8")).toBe("{}\n");
  });

  it("prints a line on standard output", () => {
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    nodeIo(root).out("hello");
    expect(write).toHaveBeenCalledWith("hello\n");
  });
});
