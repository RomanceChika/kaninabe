import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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

/** A tree with a `bin/route.mjs` that is the given source, and an `outside` folder next to it with a file `secret.mjs`. */
const treeWith = (source: string): { tree: string; outside: string } => {
  const base = temporary();
  const tree = path.join(base, "tree");
  const outside = path.join(base, "outside");
  mkdirSync(path.join(tree, "bin"), { recursive: true });
  mkdirSync(outside);
  writeFileSync(path.join(tree, "bin/route.mjs"), source);
  writeFileSync(path.join(outside, "secret.mjs"), "console.error('secret ran');\n");
  symlinkSync(path.join(outside, "secret.mjs"), path.join(tree, "link.mjs"));
  return { tree, outside };
};

const head = 'import fs from "node:fs";import cp from "node:child_process";import path from "node:path";const here=path.dirname(new URL(import.meta.url).pathname);const mode=process.argv[2];\n';

describe("what a route may do, and what node stops", () => {
  const route = (mode: string): ReturnType<typeof runRoute> & { tree: string } => {
    const { tree } = treeWith(
      head +
        'if(mode==="write-in")fs.writeFileSync(path.join(here,"../written.txt"),"x");' +
        'if(mode==="write-out")fs.writeFileSync(path.join(here,"../../outside/written.txt"),"x");' +
        'if(mode==="read-out")fs.readFileSync(path.join(here,"../../outside/secret.mjs"));' +
        'if(mode==="child")cp.spawnSync(process.execPath,["-e",""]);' +
        'if(mode==="cwd")process.exit(process.cwd()===path.resolve(here,"..")?0:3);' +
        'if(mode==="read-link")fs.readFileSync(path.join(here,"../link.mjs"));' +
        'if(mode==="import-link")await import("../link.mjs");' +
        'if(mode==="import-data")await import("data:text/javascript,0");\n',
    );
    return { ...runRoute(tree, "bin/route.mjs", mode, 30), tree };
  };

  it("serves a route that writes a file inside the tree", () => {
    const outcome = route("write-in");
    expect(outcome).toMatchObject({ kind: "done", code: 0 });
    expect(existsSync(path.join(outcome.tree, "written.txt"))).toBe(true);
  });

  it("starts the route with the tree as its working folder", () => {
    expect(route("cwd")).toMatchObject({ kind: "done", code: 0 });
  });

  it.each([
    ["write-out", "FileSystemWrite"],
    ["read-out", "FileSystemRead"],
    ["import-link", "FileSystemRead"],
    ["child", "ChildProcess"],
  ])("stops a route that does %s, and node names the permission %s", (mode, permission) => {
    const outcome = route(mode);
    expect(outcome).toMatchObject({ kind: "done", code: 1 });
    expect(outcome).toHaveProperty("stderr", expect.stringContaining(`permission: '${permission}'`));
  });

  it("does not stop a route that reads a file outside through a link of the tree with fs, or that imports a data: module (the limits, in known-gaps)", () => {
    expect(route("read-link")).toMatchObject({ kind: "done", code: 0 });
    expect(route("import-data")).toMatchObject({ kind: "done", code: 0 });
  });
});

describe("a route that does not end", () => {
  it("is killed when it ignores SIGTERM, and gives no verdict at the time it was given", () => {
    const { tree } = treeWith('process.on("SIGTERM",()=>{});setTimeout(()=>{},8000);\n');
    const started = Date.now();
    expect(runRoute(tree, "bin/route.mjs", "verify", 0.5)).toEqual({ kind: "timeout" });
    expect(Date.now() - started).toBeLessThan(4000);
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
