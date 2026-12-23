import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { nodeIo, runRoute } from "../node-io.ts";
import { fixture, root } from "./support.ts";

const folders: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

const temporary = (): string => {
  const folder = realpathSync(mkdtempSync(path.join(tmpdir(), "dist-check-")));
  folders.push(folder);
  return folder;
};

describe("a route is started as a process that can read only the tree", () => {
  it("is served when its target is a file of the tree and ends with 0", () => {
    expect(runRoute(fixture("pkg-ok"), "bin/kaninabe.mjs", "verify", 30)).toEqual({ kind: "done", code: 0, stderr: "" });
  });

  it("is not served when its command is not one of the bin", () => {
    const outcome = runRoute(fixture("pkg-ok"), "bin/kaninabe.mjs", "oracle", 30);
    expect(outcome).toMatchObject({ kind: "done", code: 2 });
    expect(outcome).toHaveProperty("stderr", "unknown command: oracle\n");
  });

  it("is not served when its target is not among the files of the package", () => {
    const outcome = runRoute(fixture("pkg-missing-target"), "bin/kaninabe.mjs", "generate", 30);
    expect(outcome).toMatchObject({ kind: "done", code: 1 });
    expect(outcome).toHaveProperty("stderr", expect.stringContaining("ERR_MODULE_NOT_FOUND"));
  });

  it("is stopped by node when its target is a file of the development tree, which the same file runs without the restriction (control)", () => {
    const outcome = runRoute(fixture("pkg-resolves-into-tree"), "bin/kaninabe.mjs", "generate", 30);
    expect(outcome).toMatchObject({ kind: "done", code: 1 });
    expect(outcome).toHaveProperty("stderr", expect.stringContaining("ERR_ACCESS_DENIED"));
    const free = spawnSync(process.execPath, [path.join(fixture("pkg-resolves-into-tree"), "cli/generate.mjs")], { encoding: "utf8" });
    expect([free.status, free.stdout]).toEqual([0, "generate\n"]);
  });

  it("serves the same route through a link to the tree, and from a path that is relative to where it is started", () => {
    const link = path.join(temporary(), "tree");
    symlinkSync(fixture("pkg-ok"), link);
    expect(runRoute(link, "bin/kaninabe.mjs", "generate", 30)).toEqual({ kind: "done", code: 0, stderr: "" });
    expect(runRoute(path.relative(process.cwd(), fixture("pkg-ok")), "bin/kaninabe.mjs", "generate", 30)).toEqual({ kind: "done", code: 0, stderr: "" });
  });

  it("gives no verdict when a route does not end in time", () => {
    const folder = temporary();
    mkdirSync(path.join(folder, "bin"));
    writeFileSync(path.join(folder, "bin/slow.mjs"), "setInterval(() => {}, 1000);\n");
    expect(runRoute(folder, "bin/slow.mjs", "verify", 0.5)).toEqual({ kind: "timeout" });
  });
});

describe("the real Io", () => {
  it("reads a file from disk, throws for a file that is not there, runs a route and writes to the two streams", () => {
    const io = nodeIo();
    expect(io.read(root("basis-paths.tsv"))).toContain("basis\t");
    expect(() => io.read(root("no-such-file"))).toThrow();
    expect(io.run(fixture("pkg-ok"), "bin/kaninabe.mjs", "verify")).toEqual({ kind: "done", code: 0, stderr: "" });
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    io.out("to out");
    io.err("to err");
    expect(out).toHaveBeenCalledWith("to out");
    expect(err).toHaveBeenCalledWith("to err");
  });

  it("gives a route the time it is given", () => {
    const folder = temporary();
    mkdirSync(path.join(folder, "bin"));
    writeFileSync(path.join(folder, "bin/slow.mjs"), "setInterval(() => {}, 1000);\n");
    expect(nodeIo(0.5).run(folder, "bin/slow.mjs", "verify")).toEqual({ kind: "timeout" });
  });
});
