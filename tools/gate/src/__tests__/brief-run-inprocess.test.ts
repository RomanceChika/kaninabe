import { spawnSync } from "node:child_process";
import { ChildProcess } from "node:child_process";
import { channel } from "node:diagnostics_channel";
import { closeSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { briefRun } from "../brief-run/run.ts";
import { deadline, execute } from "../brief-run/runner.ts";
import { realLocal } from "../local-pass/local.ts";
import { main } from "../main.ts";
import type { Io } from "../main.ts";
import { brief, facts, touch, tree } from "./brief-run-support.ts";
import { GATE_USAGE } from "./usage.ts";

// A delayed disk error can first surface on close. Keep the real close even in that case.
vi.mock(import("node:fs"), async (original) => {
  const fs = await original();
  return { ...fs, closeSync: vi.fn(fs.closeSync) };
});

const fixture = (source: string, git = true) => {
  const t = tree(source, "ST-99.md", git);
  const local = realLocal(t.root, process.env);
  const lines: string[] = [];
  const io: Io = { read: () => undefined, out: (line) => lines.push(line) };
  const run = async (...args: string[]) => {
    const code = await briefRun([t.file, ...args], local, io);
    return { code, lines, output: lines.join("\n") };
  };
  const log = (id: string) => path.join(t.root, t.logs, id + ".log");
  return { ...t, local, lines, io, run, log };
};

describe("brief-run in process (ST-56, item 9)", () => {
  // These tests assume that the temp folder (TMPDIR) is not inside a git work tree.
  it("has a temp folder outside any work tree", () => {
    expect(spawnSync("git", ["rev-parse", "--is-inside-work-tree"], { cwd: tmpdir(), encoding: "utf8" }).stdout.trim()).not.toBe("true");
  });

  it.each(["local", "runner"])("prints usage without the %s", async (missing) => {
    const t = fixture(brief([["true"]]), false);
    const code = await main(["brief-run", t.file], t.io, undefined,
      missing === "local" ? undefined : t.local, undefined, missing === "runner" ? undefined : briefRun);
    expect(code).toBe(2);
    expect(t.lines).toEqual(GATE_USAGE);
  });

  it("dispatches through main and cancels a deadline beyond Node's single timer limit", async () => {
    const t = fixture(brief([["echo $SKIP"]], [["false"], ['sleep 0.05; echo "${A}:$B"']]));
    const args = ["brief-run", t.file, "--items", "8", "--only", "2", "--when", "planning",
      "--var", "A=b=c", "--var", "B=", "--timeout", "2147484"];
    expect(await main(args, t.io, undefined, t.local, undefined, briefRun)).toBe(0);
    expect(t.lines).toEqual([t.digest, "8.2 green 0 1 " + t.logs + "/8.2.log"]);
    expect(readFileSync(t.log("8.2"), "utf8")).toBe("b=c:\n");
  });

  it("rejects malformed arguments before starting commands", async () => {
    const t = fixture(brief([["touch ran"]]), false);
    const invalid = [
      "--items 9", "--items 7 --items 7", "--items 7 --when planning", "--when later",
      "--when planning --when planning", "--only 3", "--items 8 --only 01", "--items 7 --only 0",
      "--items 7 --only 1 --only 1", "--timeout 0", "--timeout -1", "--timeout 1.5", "--timeout 010",
      "--timeout 1 --timeout 1", "--var foo=1", "--var =1", "--var A", "--var A=1 --var A=2",
      "--var", "--items", "--when", "--only", "--timeout", "--unknown 7",
    ];
    const cases = [[], [""], [t.file, t.file], ...invalid.map((s) => [t.file, ...s.split(" ")])];
    for (const words of cases) {
      expect(await briefRun(words, t.local, t.io), JSON.stringify(words)).toBe(2);
    }
    // Whether the digest line is printed for these is left to the implementer (item 9): only the entries are checked.
    expect(t.lines.filter((line) => /^[78]\.\d+ /.test(line))).toEqual([]);
    expect(existsSync(path.join(t.root, "ran"))).toBe(false);
  });

  // The usage of an argument error is the choice of this implementation (as for the other commands of gate); item 9 does not decide it.
  it("prints the usage of gate for an argument error", async () => {
    const t = fixture(brief([["true"]]), false);
    expect(await briefRun([t.file, "--items", "9"], t.local, t.io)).toBe(2);
    expect(t.lines).toEqual(GATE_USAGE);
  });

  // Rejecting a file name with no usable stem is the choice of this implementation (item 9 and the given do not decide it); the logs must stay out of the folders of other briefs.
  it.each([".md", "..md", "...md"])("stops before any command when the file name %s leaves no usable log folder", async (name) => {
    const t = fixture(brief([[touch]]), true);
    writeFileSync(path.join(t.root, name), readFileSync(path.join(t.root, t.file)));
    const code = await briefRun([name, ...t.markArgs, ...facts], t.local, t.io);
    expect(code).toBe(2);
    expect(existsSync(path.join(t.root, "ran"))).toBe(false);
    expect(existsSync(path.join(t.root, ".build/logs/brief-run/7.1.log"))).toBe(false);
    expect(existsSync(path.join(t.root, ".build/logs/7.1.log"))).toBe(false);
  });

  it("rejects an unreadable path before printing a digest", async () => {
    const t = fixture(brief([["true"]]), false);
    expect(await briefRun(["missing.md"], t.local, t.io)).toBe(2);
    expect(t.lines).toEqual([expect.stringContaining("ENOENT")]);
  });

  it("checks unselected conditions before starting facts", async () => {
    const t = fixture(brief([[touch]]).replace("when: planning", "when: later"), false);
    expect((await t.run(...facts, ...t.markArgs)).code).toBe(2);
    expect(t.lines).toEqual([t.digest, expect.stringMatching(/brief-form-conditions line \d+/)]);
    expect(existsSync(path.join(t.root, "ran"))).toBe(false);
  });

  it("checks all names before starting the first command", async () => {
    const t = fixture(brief([[touch], ["echo ${MISSING}"]]), false);
    expect((await t.run(...t.markArgs)).code).toBe(2);
    expect(t.lines).toEqual([t.digest, "gate: could not run (missing --var assignment)"]);
    expect(existsSync(path.join(t.root, "ran"))).toBe(false);
  });

  it("rejects an empty selection", async () => {
    const t = fixture(brief([["true"]]), false);
    expect((await t.run("--when", "on the PR")).code).toBe(2);
    expect(t.lines).toEqual([t.digest, "gate: could not run (no entries selected)"]);
  });

  it("selects by time alone without requiring variables from other entries", async () => {
    const t = fixture(brief([["echo $SKIP"]], [["echo $LATER", "exit 0", "on the PR"], ["echo now"]]));
    t.check(await t.run("--when", "planning"), 0, [["8.2", "green", 0, "now\n"]]);
  });

  it.each(["outside", "missing git"])("requires a work tree (%s)", async (which) => {
    const t = fixture(brief([[touch]]), false);
    const local = which === "outside" ? t.local : realLocal(t.root, { PATH: t.root });
    expect(await briefRun([t.file, ...t.markArgs], local, t.io)).toBe(2);
    expect(t.lines).toContain("gate: could not run (cannot determine work tree root)");
    expect(existsSync(path.join(t.root, "ran"))).toBe(false);
  });

  it("prepares every log before running the first command", async () => {
    const t = fixture(brief([[touch]]));
    mkdirSync(t.log("8.1"), { recursive: true });
    expect((await t.run(...t.markArgs)).code).toBe(2);
    expect(t.lines).toEqual([t.digest, expect.stringContaining("EISDIR")]);
    expect(existsSync(path.join(t.root, "ran"))).toBe(false);
  });

  it("allows silent nonzero exits and unjudged results", async () => {
    const t = fixture(brief([["exit 1", "no output (silent)"], ["printf 'one\\ntwo'; exit 5", "exit 05"],
      ["exit 3", "exit 3 (expected)"]]));
    t.check(await t.run(...facts), 0, [
      ["7.1", "green", 1, ""], ["7.2", "unjudged", 5, "one\ntwo"], ["7.3", "green", 3, ""],
    ]);
  });

  it("keeps running both items after mismatches and signal death", async () => {
    const t = fixture(brief([["false"], ["echo noise >&2", "no output"], ["kill -TERM $$", "exit 143"]]));
    const result = await t.run();
    t.check(result, 1, [
      ["7.1", "red", 1, ""], ["7.2", "red", 0, "noise\n"], ["7.3", "red", 143, ""], ["8.1", "green", 0, ""],
    ]);
    expect(t.lines[3]).toMatch(/ SIGTERM$/);
  });

  it("kills the group on timeout even for an unjudged expectation", async () => {
    const t = fixture(brief([["(sleep 3; echo late) & wait", "inspect"]]));
    const result = await t.run("--timeout", "1");
    t.check(result, 1, [["7.1", "red", 124, ""], ["8.1", "green", 0, ""]]);
    expect(t.lines[1]).toMatch(/ timeout$/);
  });

  it("reports timeout if the group has exited but a pipe is still open", async () => {
    const command = "setsid sleep 1.3 &";
    const t = fixture(brief([[command]]), false);
    // The shell exits immediately. The new session retains the pipe until sleep exits.
    const result = await execute(command, t.root, process.env, t.root + "/log", 1);
    expect(result).toEqual({ code: 124, lines: 0, failure: "timeout" });
  });

  it.each(["PATH=missing", "A=bad\0value"])("reports asynchronous or synchronous spawn failure for %j", async (value) => {
    const t = fixture(brief([["true", "exit 127"]]));
    t.check(await t.run(...facts, "--var", value), 1, [["7.1", "red", 127, ""]]);
    expect(t.lines[1]).toMatch(/ sh failed to start$/);
  });

  it("reports late open and write errors and continues to the next item", async () => {
    const t = fixture(brief([
      ['unlink "$DIR/7.2.log" && mkdir "$DIR/7.2.log" && ln -sf /dev/full "$DIR/7.3.log"'],
      ["echo lost"], ["echo full"],
    ]));
    const result = await t.run("--var", "DIR=" + t.logs);
    expect(result.code).toBe(1);
    expect(t.lines).toEqual([t.digest,
      "7.1 green 0 0 " + t.logs + "/7.1.log",
      "7.2 red 0 1 " + t.logs + "/7.2.log log write failed",
      "7.3 red 0 1 " + t.logs + "/7.3.log log write failed",
      "8.1 green 0 0 " + t.logs + "/8.1.log",
    ]);
  });

  // The next two tests are about the structure of this implementation (log closed with closeSync, output read from pipes), kept for coverage.
  it("reports a delayed close error even when all output reached the log", async () => {
    const t = fixture(brief([["echo ok"]]), false);
    const close = vi.mocked(closeSync);
    const realClose = await vi.importActual<typeof import("node:fs")>("node:fs");
    close.mockImplementationOnce((fd) => {
      realClose.closeSync(fd);
      throw new Error("I/O error on close");
    });
    try {
      const result = await execute("echo ok", t.root, process.env, t.root + "/log", 5);
      expect(result).toEqual({ code: 0, lines: 1, failure: "log write failed" });
      expect(readFileSync(t.root + "/log", "utf8")).toBe("ok\n");
    } finally {
      close.mockReset();
      close.mockImplementation(realClose.closeSync);
    }
  });

  it("reports a broken output pipe even when the shell succeeds", async () => {
    const t = fixture(brief([["true"]]), false);
    const children = channel("child_process");
    const breakPipe = (message: unknown) => {
      const child: unknown = typeof message === "object" && message !== null ? Reflect.get(message, "process") : undefined;
      if (!(child instanceof ChildProcess)) throw new Error("the diagnostics message names no child process");
      child.once("spawn", () => child.stdout?.destroy(new Error("read failed")));
    };
    children.subscribe(breakPipe);
    try {
      const result = await execute("true", t.root, process.env, t.root + "/log", 5);
      expect(result).toEqual({ code: 0, lines: 0, failure: "log write failed" });
    } finally {
      children.unsubscribe(breakPipe);
    }
  });
});

// Structure of this implementation (a timer chain in an exported `deadline`), kept for coverage; item 9 does not require it.
describe("deadline of brief-run", () => {
  it("fires once after a delay above the limit of one timer, and not before", () => {
    vi.useFakeTimers();
    try {
      const stop = vi.fn();
      const limit = 2 ** 31 - 1;
      deadline(limit + 5, stop);
      vi.advanceTimersByTime(limit);
      expect(stop).not.toHaveBeenCalled();
      vi.advanceTimersByTime(5);
      expect(stop).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not fire once it is cancelled", () => {
    vi.useFakeTimers();
    try {
      const stop = vi.fn();
      deadline(1000, stop)();
      vi.advanceTimersByTime(2000);
      expect(stop).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
