import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { nodeIo } from "../node-io.ts";

const here = path.dirname(fileURLToPath(import.meta.url));

describe("the real Io", () => {
  afterEach(() => vi.restoreAllMocks());

  it("reads a file, says whether a path is there, and lists the files of a folder of the repository", () => {
    const io = nodeIo();
    const folder = path.join(here, "..");
    expect(io.read(path.join(folder, "commands.table.ts"))).toContain("playbooks");
    expect(io.has(folder, "main.ts")).toBe(true);
    expect(io.has(folder, "none.ts")).toBe(false);
    expect(io.files(folder)).toContain("main.ts");
  });

  it("does not list a folder that is not there, and skips the folders that hold no file of the tree", () => {
    const folder = mkdtempSync(path.join(tmpdir(), "promises-"));
    try {
      writeFileSync(path.join(folder, "a.txt"), "x");
      for (const skipped of [".git", "node_modules", ".build"]) {
        mkdirSync(path.join(folder, skipped));
        writeFileSync(path.join(folder, skipped, "x.md"), "x");
      }
      mkdirSync(path.join(folder, "deep", "node_modules"), { recursive: true });
      writeFileSync(path.join(folder, "deep", "node_modules", "x.md"), "x");
      mkdirSync(path.join(folder, "deep", "node_modules-x"), { recursive: true });
      writeFileSync(path.join(folder, "deep", "node_modules-x", "y.md"), "y");
      expect(nodeIo().files(folder).sort()).toEqual(["a.txt", "deep/node_modules-x/y.md"]);
      expect(nodeIo().files(path.relative(process.cwd(), folder)).sort()).toEqual(["a.txt", "deep/node_modules-x/y.md"]);
      expect(() => nodeIo().files(path.join(folder, "gone"))).toThrow();
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("does not list a symbolic link, and does not follow it", () => {
    const folder = mkdtempSync(path.join(tmpdir(), "promises-"));
    try {
      writeFileSync(path.join(folder, "a.txt"), "x");
      symlinkSync(path.join(folder, "a.txt"), path.join(folder, "link.txt"));
      mkdirSync(path.join(folder, "real"));
      writeFileSync(path.join(folder, "real", "b.txt"), "x");
      symlinkSync(path.join(folder, "real"), path.join(folder, "linked"));
      symlinkSync(folder, path.join(folder, "real", "up"));
      expect(nodeIo().files(folder).sort()).toEqual(["a.txt", "real/b.txt"]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("writes to the two streams", () => {
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    nodeIo().out("a");
    nodeIo().err("b");
    expect([out.mock.calls[0]?.[0], err.mock.calls[0]?.[0]]).toEqual(["a", "b"]);
  });
});
