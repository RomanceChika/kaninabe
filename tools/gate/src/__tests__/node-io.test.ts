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

  it("prints a line on standard output", () => {
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    nodeIo(root).out("hello");
    expect(write).toHaveBeenCalledWith("hello\n");
  });
});
