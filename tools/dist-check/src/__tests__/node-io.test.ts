import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { main } from "../main.ts";
import type { Outcome } from "../main.ts";
import { nodeIo, runRoute } from "../node-io.ts";
import { Stop } from "../stop.ts";
import { fixture, fixtureFile, root } from "./support.ts";

/** The arguments of the program for a tree, with the rows and the book of the fixture `pkg-ok` and the real module tree. */
const argsOf = (tree: string): string[] => [fixtureFile("pkg-ok", "routes.json"), root("arch/v3/module-tree.json"), fixtureFile("pkg-ok", "book.md"), "1", tree];

const stateSchema = z.object({ env: z.record(z.string(), z.string()), cwd: z.string(), home: z.boolean(), tmp: z.boolean() });

/** What a route that ended wrote to its standard error. */
const stderrOf = (outcome: Outcome): string => {
  if (outcome.kind !== "done") throw new Error("the route was expected to end");
  return outcome.stderr;
};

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

describe("a route is run in a copy of the tree, as an ordinary node program with a small environment", () => {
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

  it("is not served when its target is a file of the development tree that it reaches by a relative path that leaves the package: the copy has no such file, and the same file runs from the tree itself (control)", () => {
    const outcome = runRoute(fixture("pkg-resolves-into-tree"), "bin/kaninabe.mjs", "generate", 30);
    expect(outcome).toMatchObject({ kind: "done", code: 1 });
    expect(outcome).toHaveProperty("stderr", expect.stringContaining("ERR_MODULE_NOT_FOUND"));
    const free = spawnSync(process.execPath, [path.join(fixture("pkg-resolves-into-tree"), "compiler/cli/generate.mjs")], { encoding: "utf8" });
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
  return { tree, outside };
};

const head = 'import fs from "node:fs";import cp from "node:child_process";import path from "node:path";const here=path.dirname(new URL(import.meta.url).pathname);const mode=process.argv[2];\n';

describe("what a route may do", () => {
  const route = (mode: string): ReturnType<typeof runRoute> & { tree: string } => {
    const { tree } = treeWith(
      head +
        'if(mode==="write-in")fs.writeFileSync(path.join(here,"../written.txt"),"x");' +
        'if(mode==="child")process.exit(cp.spawnSync(process.execPath,["-e",""]).status);' +
        'if(mode==="cwd")process.exit(process.cwd()===path.resolve(here,"..")?0:3);' +
        'if(mode==="absent")process.exit(fs.existsSync(path.join(here,"../written.txt"))?3:0);' +
        'if(mode==="where")console.error(process.cwd());' +
        'if(mode==="noisy")process.stderr.write("x".repeat(1_500_000));' +
        'if(mode==="env")console.error(JSON.stringify(process.env));' +
        'if(mode==="state")console.error(JSON.stringify({env:process.env,cwd:process.cwd(),home:fs.existsSync(process.env.HOME),tmp:fs.existsSync(process.env.TMPDIR)}));\n',
    );
    return { ...runRoute(tree, "bin/route.mjs", mode, 30), tree };
  };

  it("serves a route that writes a file inside the tree, and the file is written in the copy, not in the tree that the caller gave", () => {
    const outcome = route("write-in");
    expect(outcome).toMatchObject({ kind: "done", code: 0 });
    expect(existsSync(path.join(outcome.tree, "written.txt"))).toBe(false);
  });

  it("starts the route with the copy of the tree as its working folder, and removes the copy when the route is over", () => {
    expect(route("cwd")).toMatchObject({ kind: "done", code: 0 });
    const outcome = route("where");
    const copy = stderrOf(outcome).trim();
    expect(copy).not.toBe("");
    expect(copy).not.toBe(outcome.tree);
    expect(existsSync(copy)).toBe(false);
  });

  it("removes the copy when the route does not end in time", () => {
    const { tree } = treeWith('console.error(process.cwd());setInterval(()=>{},1000);\n');
    const own = temporary(); // the folder for the copies, so that other tests that run in parallel do not count
    const saved = process.env["TMPDIR"];
    process.env["TMPDIR"] = own;
    try {
      expect(runRoute(tree, "bin/route.mjs", "verify", 0.5)).toEqual({ kind: "timeout" });
    } finally {
      if (saved === undefined) delete process.env["TMPDIR"];
      else process.env["TMPDIR"] = saved;
    }
    expect(readdirSync(own)).toEqual([]);
  });

  it("serves a route that starts a process (the process is not judged)", () => {
    expect(route("child")).toMatchObject({ kind: "done", code: 0 });
  });

  it("does not stop a route that reads a file outside the copy by an absolute path (the limit, in the brief), and stops one that reads it by a relative path", () => {
    const { tree, outside } = treeWith("");
    writeFileSync(path.join(tree, "bin/route.mjs"), `import fs from "node:fs";process.exit(fs.readFileSync(${JSON.stringify(path.join(outside, "secret.mjs"))},"utf8").includes("secret")?0:3);\n`);
    expect(runRoute(tree, "bin/route.mjs", "verify", 30)).toMatchObject({ kind: "done", code: 0 });
    writeFileSync(path.join(tree, "bin/route.mjs"), 'import fs from "node:fs";fs.readFileSync(new URL("../../outside/secret.mjs",import.meta.url));\n');
    expect(runRoute(tree, "bin/route.mjs", "verify", 30)).toMatchObject({ kind: "done", code: 1 }); // by a relative path, the copy has no such file
  });

  it("starts the route with a small environment: only the folder of the node that runs it on PATH (whatever the caller's PATH holds), and a HOME and a TMPDIR that are folders next to the copy (they exist while the route runs); the holder of both is removed with the route", () => {
    const saved = process.env["PATH"];
    process.env["PATH"] = `${root("node_modules/.bin")}${path.delimiter}${saved ?? ""}`;
    let outcome: ReturnType<typeof route>;
    try {
      outcome = route("state");
    } finally {
      if (saved === undefined) delete process.env["PATH"];
      else process.env["PATH"] = saved;
    }
    const state = stateSchema.parse(JSON.parse(stderrOf(outcome)));
    const holder = path.dirname(state.cwd);
    expect(state.env).toEqual({ PATH: path.dirname(process.execPath), HOME: path.join(holder, "home"), TMPDIR: path.join(holder, "tmp") });
    expect(Object.values(state.env).filter((value) => value.includes(root("")))).toEqual([]);
    expect([state.home, state.tmp]).toEqual([true, true]);
    expect(existsSync(holder)).toBe(false);
  });

  it("serves a route that ends with 0 after it wrote about a megabyte to the standard error", () => {
    expect(route("noisy")).toMatchObject({ kind: "done", code: 0 });
  });
});

/** Every file and folder under the folder, with the content of each file, as one string to compare. */
const snapshot = (folder: string, base: string = folder): string[] =>
  readdirSync(folder, { withFileTypes: true })
    .flatMap((e) => {
      const p = path.join(folder, e.name);
      return e.isDirectory() ? [`d ${path.relative(base, p)}`, ...snapshot(p, base)] : [`f ${path.relative(base, p)} ${readFileSync(p, "utf8")}`];
    })
    .sort();

describe("each route is run on its own copy, so that a route cannot change the tree or what the next route sees", () => {
  const source =
    head +
    'if(mode==="write-in")fs.writeFileSync(path.join(here,"../written.txt"),"x");' +
    'if(mode==="absent")process.exit(fs.existsSync(path.join(here,"../written.txt"))?3:0);\n';

  it("does not show a file that an earlier route wrote to a later route, and leaves the tree the same before and after", () => {
    const { tree } = treeWith(source);
    const before = snapshot(tree);
    expect(runRoute(tree, "bin/route.mjs", "write-in", 30)).toMatchObject({ kind: "done", code: 0 });
    expect(runRoute(tree, "bin/route.mjs", "absent", 30)).toMatchObject({ kind: "done", code: 0 });
    expect(snapshot(tree)).toEqual(before);
  });

  it("does not let a route write through a link of the tree to a file of the tree: the link points into the copy, so the tree is the same before and after and a later route sees the file as it was", () => {
    const { tree } = treeWith(
      head +
        'if(mode==="write-link")fs.writeFileSync(path.join(here,"../alias.txt"),"changed");' +
        'if(mode==="read")process.exit(fs.readFileSync(path.join(here,"../real.txt"),"utf8")==="inside"&&fs.readFileSync(path.join(here,"../alias.txt"),"utf8")==="inside"?0:3);\n',
    );
    writeFileSync(path.join(tree, "real.txt"), "inside");
    symlinkSync("real.txt", path.join(tree, "alias.txt"));
    const before = snapshot(tree);
    expect(runRoute(tree, "bin/route.mjs", "write-link", 30)).toMatchObject({ kind: "done", code: 0 });
    expect(snapshot(tree)).toEqual(before);
    expect(runRoute(tree, "bin/route.mjs", "read", 30)).toMatchObject({ kind: "done", code: 0 });
  });

  it("does not let a route that writes its own target make a later route that has no target green", () => {
    const base = temporary();
    const tree = path.join(base, "tree");
    mkdirSync(path.join(tree, "bin"), { recursive: true });
    writeFileSync(path.join(tree, "bin/route.mjs"), 'import fs from "node:fs";if(process.argv[2]==="make")fs.writeFileSync(new URL("./target.mjs",import.meta.url),"");else await import("./target.mjs");\n');
    expect(runRoute(tree, "bin/route.mjs", "make", 30)).toMatchObject({ kind: "done", code: 0 });
    expect(runRoute(tree, "bin/route.mjs", "use", 30)).toMatchObject({ kind: "done", code: 1 });
  });
});

describe("a link of the tree that points out of it is red (exit 1) and the route is not run", () => {
  const withLink = (make: (tree: string, outside: string) => void): { tree: string; outside: string; secret: string } => {
    const { tree, outside } = treeWith("console.error('ran');\n");
    make(tree, outside);
    return { tree, outside, secret: path.join(outside, "secret.mjs") };
  };

  it.each([
    ["a file", "link.mjs", (tree: string, outside: string) => symlinkSync(path.join(outside, "secret.mjs"), path.join(tree, "link.mjs"))],
    ["a folder, with the link in a folder of the tree", "sub/link", (tree: string, outside: string) => { mkdirSync(path.join(tree, "sub")); symlinkSync(outside, path.join(tree, "sub/link")); }],
    ["the tree itself", "link.mjs", (tree: string) => symlinkSync(tree, path.join(tree, "link.mjs"))],
    ["the folder above the tree", "link.mjs", (tree: string) => symlinkSync(path.dirname(tree), path.join(tree, "link.mjs"))],
    ["nothing (it dangles)", "link.mjs", (tree: string) => symlinkSync(path.join(tree, "no-such-file"), path.join(tree, "link.mjs"))],
  ])("stops, names the link and does not run the route, for a link to %s", (_name, named, make) => {
    const { tree, secret } = withLink(make);
    const before = readFileSync(secret, "utf8");
    let thrown: unknown;
    try {
      runRoute(tree, "bin/route.mjs", "verify", 30);
    } catch (error) {
      thrown = error;
    }
    if (!(thrown instanceof Stop)) throw new Error("the route was expected to stop with a Stop");
    expect(thrown.message).toBe(`the tree has a link that does not point to a file of the tree, so the routes cannot be held to it: ${named}`);
    expect(readFileSync(secret, "utf8")).toBe(before);
  });

  it("does not let a route write the file that a link of the tree points to (the file outside stays as it was)", () => {
    const { tree, outside } = treeWith('import fs from "node:fs";fs.writeFileSync(new URL("../link.mjs",import.meta.url),"changed");\n');
    const secret = path.join(outside, "secret.mjs");
    symlinkSync(secret, path.join(tree, "link.mjs"));
    const before = readFileSync(secret, "utf8");
    expect(() => runRoute(tree, "bin/route.mjs", "verify", 30)).toThrow(Stop);
    expect(readFileSync(secret, "utf8")).toBe(before);
  });

  it("serves a route when a link of the tree points to a file of the tree, and the route reads it through the link", () => {
    const { tree } = treeWith('import fs from "node:fs";process.exit(fs.readFileSync(new URL("../alias.txt",import.meta.url),"utf8")==="inside"?0:3);\n');
    writeFileSync(path.join(tree, "real.txt"), "inside");
    symlinkSync("real.txt", path.join(tree, "alias.txt"));
    expect(runRoute(tree, "bin/route.mjs", "verify", 30)).toMatchObject({ kind: "done", code: 0 });
  });

  it("gives no verdict for a file of the tree that is neither a file, a folder nor a link", () => {
    const { tree } = treeWith("console.error('ran');\n");
    execFileSync("mkfifo", [path.join(tree, "pipe")]);
    expect(() => runRoute(tree, "bin/route.mjs", "verify", 30)).toThrow(new Stop("the tree has a file that is neither a file, a folder nor a link: pipe"));
  });

  it("serves a route when a link of the tree points to a file whose name begins with two dots (it is inside the tree)", () => {
    const { tree } = treeWith('import fs from "node:fs";process.exit(fs.readFileSync(new URL("../alias.txt",import.meta.url),"utf8")==="inside"?0:3);\n');
    writeFileSync(path.join(tree, "..odd"), "inside");
    symlinkSync("..odd", path.join(tree, "alias.txt"));
    expect(runRoute(tree, "bin/route.mjs", "verify", 30)).toMatchObject({ kind: "done", code: 0 });
  });

  it("makes the program exit 1 and name the link, for a tree whose package has no bin, and starts no route", () => {
    const { tree } = withLink((t, outside) => symlinkSync(path.join(outside, "secret.mjs"), path.join(t, "link.mjs")));
    writeFileSync(path.join(tree, "package.json"), "{}");
    let out = "";
    const code = main(argsOf(tree), { ...nodeIo(), out: (t) => void (out += t), err: () => undefined });
    expect({ code, out }).toEqual({ code: 1, out: `dist-check: the tree has a link that does not point to a file of the tree, so the routes cannot be held to it: link.mjs\ndist-check: 1 finding(s)\n` });
  });

  it("looks at the tree without running a route (inspect), and names every link that does not point to a file of the tree, as a path of the tree", () => {
    const { tree } = withLink((t, outside) => {
      symlinkSync(path.join(outside, "secret.mjs"), path.join(t, "link.mjs"));
      mkdirSync(path.join(t, "sub"));
      symlinkSync(path.join(t, "no-such-file"), path.join(t, "sub/dangling"));
      writeFileSync(path.join(t, "real.txt"), "inside");
      symlinkSync("real.txt", path.join(t, "alias.txt"));
    });
    expect(nodeIo().inspect(tree).sort()).toEqual(["link.mjs", path.join("sub", "dangling")]);
    expect(nodeIo().inspect(fixture("pkg-ok"))).toEqual([]);
  });

  it("makes the program exit 1 with the link named on the standard output, and nothing on the standard error, and does not let a route write the file that the link points to", () => {
    const { tree, outside } = treeWith('import fs from "node:fs";fs.writeFileSync(new URL("../link.mjs",import.meta.url),"changed");\n');
    const secret = path.join(outside, "secret.mjs");
    symlinkSync(secret, path.join(tree, "link.mjs"));
    writeFileSync(path.join(tree, "package.json"), JSON.stringify({ bin: { kaninabe: "bin/route.mjs" } }));
    const before = readFileSync(secret, "utf8");
    let out = "";
    let err = "";
    const code = main(argsOf(tree), { ...nodeIo(), out: (t) => void (out += t), err: (t) => void (err += t) });
    expect({ code, err }).toEqual({ code: 1, err: "" });
    expect(out).toBe("dist-check: the tree has a link that does not point to a file of the tree, so the routes cannot be held to it: link.mjs\ndist-check: 1 finding(s)\n");
    expect(readFileSync(secret, "utf8")).toBe(before);
  });

  it("makes the program exit 2 for a tree that has a file that is neither a file, a folder nor a link", () => {
    const { tree } = treeWith("");
    writeFileSync(path.join(tree, "package.json"), "{}");
    execFileSync("mkfifo", [path.join(tree, "pipe")]);
    let err = "";
    const code = main(argsOf(tree), { ...nodeIo(), out: () => undefined, err: (t) => void (err += t) });
    expect({ code, err }).toEqual({ code: 2, err: "dist-check: the tree has a file that is neither a file, a folder nor a link: pipe\n" });
  });
});

describe("the folder for the copies is outside this repository", () => {
  const WHY = "the folder for the copies (TMPDIR) is inside this repository, so a route could find the modules of the repository above its copy: set TMPDIR to a folder outside it\n";
  /** Runs `body` with TMPDIR set to `folder`, and puts it back. */
  const withTmpdir = (folder: string, body: () => void): void => {
    const saved = process.env["TMPDIR"];
    process.env["TMPDIR"] = folder;
    try {
      body();
    } finally {
      if (saved === undefined) delete process.env["TMPDIR"];
      else process.env["TMPDIR"] = saved;
    }
  };
  const inside = (): string => {
    mkdirSync(root(".build"), { recursive: true });
    const folder = realpathSync(mkdtempSync(path.join(root(".build"), "tmp-dist-check-test-")));
    folders.push(folder);
    return folder;
  };

  it.each([
    ["a folder of this repository", (folder: string) => folder],
    ["a link (outside) to a folder of this repository", (folder: string) => { const link = path.join(temporary(), "link"); symlinkSync(folder, link); return link; }],
  ])("gives no verdict and makes no copy when TMPDIR is %s", (_name, point) => {
    const folder = inside();
    const { tree } = treeWith("process.exit(0);\n");
    withTmpdir(point(folder), () => expect(() => runRoute(tree, "bin/route.mjs", "verify", 30)).toThrow(new Stop(WHY.trimEnd())));
    expect(readdirSync(folder)).toEqual([]);
  });

  it("makes the program exit 2 with the reason on the standard error, and the route that imports a module of the repository above is not run", () => {
    const folder = inside();
    const { tree } = treeWith('await import("zod");\n');
    mkdirSync(path.join(tree, "compiler/cli"), { recursive: true }); // the target of the routes, so that the route would be started
    writeFileSync(path.join(tree, "package.json"), JSON.stringify({ bin: { kaninabe: "bin/route.mjs" } }));
    let out = "";
    let err = "";
    let code = -1;
    withTmpdir(folder, () => {
      code = main(argsOf(tree), { ...nodeIo(), out: (t) => void (out += t), err: (t) => void (err += t) });
    });
    expect({ code, out, err }).toEqual({ code: 2, out: "", err: `dist-check: ${WHY}` });
    expect(readdirSync(folder)).toEqual([]);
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

describe("a bin that is not a file inside the copy is not started, and the route is not served", () => {
  /** A tree with a `package.json` whose bin is `bin`, and an `outside/secret.mjs` that writes `outside/marker` when it is run. */
  const withBin = (bin: string, make: (tree: string, outside: string) => void = () => undefined): { tree: string; marker: string } => {
    const { tree, outside } = treeWith("process.exit(0);\n");
    const marker = path.join(outside, "marker");
    writeFileSync(path.join(outside, "secret.mjs"), `import fs from "node:fs";fs.writeFileSync(${JSON.stringify(marker)},"ran");\n`);
    mkdirSync(path.join(tree, "compiler/cli"), { recursive: true });
    writeFileSync(path.join(tree, "package.json"), JSON.stringify({ bin: { kaninabe: bin } }));
    make(tree, outside);
    return { tree, marker };
  };

  /** Runs `body` with TMPDIR set to the folder that holds the tree, so the copy is `<that folder>/dist-check-XXXX/tree` and `../../outside/secret.mjs` from it is the file `outside/secret.mjs` that exists. */
  const copiesNextTo = (tree: string, body: () => void): void => {
    const saved = process.env["TMPDIR"];
    process.env["TMPDIR"] = path.dirname(tree);
    try {
      body();
    } finally {
      if (saved === undefined) delete process.env["TMPDIR"];
      else process.env["TMPDIR"] = saved;
    }
  };

  it.each([
    ["a relative path that leaves the copy (to a file that exists)", "../../outside/secret.mjs", () => undefined],
    ["an absolute path (of a file that exists)", "<outside>", () => undefined],
    ["a folder of the copy", "bin", () => undefined],
    ["a file that is not in the copy", "bin/none.mjs", () => undefined],
    ["a link to a folder of the copy", "alias", (tree: string) => symlinkSync("bin", path.join(tree, "alias"))],
  ])("does not start the route, and says that it is not served, for a bin that is %s", (_name, bin, make) => {
    const { tree, marker } = withBin("", make);
    const given = bin === "<outside>" ? path.join(path.dirname(tree), "outside/secret.mjs") : bin;
    copiesNextTo(tree, () => expect(runRoute(tree, given, "verify", 30)).toEqual({ kind: "not-started", why: `its bin ${given} is not a file of the tree` }));
    expect(existsSync(marker)).toBe(false);
  });

  it("serves the route for a bin that is a link to a file of the copy (control)", () => {
    const { tree } = withBin("alias.mjs", (t) => symlinkSync("bin/route.mjs", path.join(t, "alias.mjs")));
    expect(runRoute(tree, "alias.mjs", "verify", 30)).toEqual({ kind: "done", code: 0, stderr: "" });
  });

  it.each(["../../outside/secret.mjs", "bin/none.mjs"])("makes the program exit 1 and name the bin %s for each route that is due, and starts no route", (bin) => {
    const { tree, marker } = withBin(bin);
    let out = "";
    let err = "";
    let code = -1;
    copiesNextTo(tree, () => {
      code = main(argsOf(tree), { ...nodeIo(), out: (t) => void (out += t), err: (t) => void (err += t) });
    });
    expect({ code, err }).toEqual({ code: 1, err: "" });
    expect(out).toBe(
      `dist-check: route verify (target cli, since 1) is not served at stage 1: its bin ${bin} is not a file of the tree\ndist-check: route generate (target cli, since 1) is not served at stage 1: its bin ${bin} is not a file of the tree\ndist-check: 2 finding(s)\n`,
    );
    expect(existsSync(marker)).toBe(false);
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

  it("says whether a path of the tree is a file or a folder of it", () => {
    const io = nodeIo();
    expect([io.has(fixture("pkg-ok"), "compiler/cli"), io.has(fixture("pkg-ok"), "compiler/cli/verify.mjs"), io.has(fixture("pkg-ok"), "conformance")]).toEqual([true, true, false]);
  });

  it("gives a route the time it is given", () => {
    const folder = temporary();
    mkdirSync(path.join(folder, "bin"));
    writeFileSync(path.join(folder, "bin/slow.mjs"), "setInterval(() => {}, 1000);\n");
    expect(nodeIo(0.5).run(folder, "bin/slow.mjs", "verify")).toEqual({ kind: "timeout" });
  });
});
