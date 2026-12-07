import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nodeIo } from "../node-io.ts";

let root = "";

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "gate-io-"));
  writeFileSync(path.join(root, "in.json"), "{}\n");
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe("nodeIo", () => {
  it("reads a file under the root, and answers undefined for a file that is not there", () => {
    const io = nodeIo(root);
    expect(io.read("in.json")).toBe("{}\n");
    expect(io.read("missing.json")).toBeUndefined();
  });

  it("reads a file named by an absolute path when the root is another folder (brief ST-29, 4.3 a)", () => {
    const other = mkdtempSync(path.join(tmpdir(), "gate-io-abs-"));
    try {
      writeFileSync(path.join(other, "abs.json"), "[1]\n");
      expect(nodeIo(root).read(path.join(other, "abs.json"))).toBe("[1]\n");
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });

  it("prints a line on standard output", () => {
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    nodeIo(root).out("hello");
    expect(write).toHaveBeenCalledWith("hello\n");
  });
});
