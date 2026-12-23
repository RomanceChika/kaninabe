import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nodeIo } from "../node-io.ts";
import type { Outcome } from "../main.ts";

/** The real Io, over a folder made with mkdtemp in the system's temporary folder; nothing is written inside the repository. */
let root = "";

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "quiet-io-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

interface Run {
  readonly outcome: Outcome;
  readonly chunks: string[];
}

const runNode = async (script: string): Promise<Run> => {
  const chunks: string[] = [];
  const outcome = await nodeIo(root).run(process.execPath, ["-e", script], (chunk: string) => {
    chunks.push(chunk);
  });
  return { outcome, chunks };
};

describe("nodeIo: the world around", () => {
  it("answers the root it was made over", () => {
    expect(nodeIo(root).root()).toBe(root);
  });

  it("reads an environment variable, and answers undefined for one that is not set", () => {
    vi.stubEnv("QUIET_TEST_VARIABLE", "value");
    expect(nodeIo(root).env("QUIET_TEST_VARIABLE")).toBe("value");
    expect(nodeIo(root).env("QUIET_TEST_VARIABLE_NOT_SET")).toBeUndefined();
  });

  it("answers the clock in milliseconds and the process id", () => {
    const before = Date.now();
    const now = nodeIo(root).now();
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(Date.now());
    expect(nodeIo(root).pid()).toBe(process.pid);
  });

  it("writes the text it is given to standard output, and adds nothing", () => {
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    nodeIo(root).out("raw text");
    expect(write).toHaveBeenCalledWith("raw text");
  });
});

describe("nodeIo: files, below the root", () => {
  it("makes a folder and the folders on the way, and again without failing", () => {
    const io = nodeIo(root);
    io.mkdirp("a/b/c");
    io.mkdirp("a/b/c");
    expect(existsSync(path.join(root, "a", "b", "c"))).toBe(true);
  });

  it("writes a file, replacing the one that is there", () => {
    const io = nodeIo(root);
    io.write("one.txt", "first");
    io.write("one.txt", "second");
    expect(readFileSync(path.join(root, "one.txt"), "utf8")).toBe("second");
  });

  it("reads a file, and answers undefined for a file that is not there", () => {
    writeFileSync(path.join(root, "two.txt"), "text é\n");
    const io = nodeIo(root);
    expect(io.read("two.txt")).toBe("text é\n");
    expect(io.read("missing.txt")).toBeUndefined();
  });

  it("removes a file, and does not fail for one that is not there", () => {
    writeFileSync(path.join(root, "gone.txt"), "x");
    const io = nodeIo(root);
    io.remove("gone.txt");
    io.remove("gone.txt");
    expect(existsSync(path.join(root, "gone.txt"))).toBe(false);
  });

  it("creates a file exclusively: the first creation fills it, a second one of the same file fails and leaves it as it was", () => {
    const io = nodeIo(root);
    expect(io.createExclusive("lock.lock", "111")).toBe(true);
    expect(io.createExclusive("lock.lock", "222")).toBe(false);
    expect(readFileSync(path.join(root, "lock.lock"), "utf8")).toBe("111");
  });

  it("does not turn another failure into `exists`: a path whose parent is a regular file throws an error with a one-line reason", () => {
    writeFileSync(path.join(root, "plain"), "x");
    let message = "";
    try {
      nodeIo(root).createExclusive("plain/lock.lock", "111");
    } catch (error) {
      message = error instanceof Error ? error.message : "";
    }
    expect(message).not.toBe("");
    expect(message).not.toContain("\n");
  });

  it("creates a file exclusively again once it was removed", () => {
    const io = nodeIo(root);
    io.createExclusive("lock.lock", "111");
    io.remove("lock.lock");
    expect(io.createExclusive("lock.lock", "333")).toBe(true);
    expect(readFileSync(path.join(root, "lock.lock"), "utf8")).toBe("333");
  });
});

describe("nodeIo: the command (row 13)", () => {
  it("reports a child that exits 0, with no chunk", async () => {
    const run = await runNode("process.exit(0)");
    expect(run.outcome).toEqual({ kind: "exit", code: 0 });
    expect(run.chunks).toEqual([]);
  });

  it("reports the exit code of a child that exits 7", async () => {
    expect((await runNode("process.exit(7)")).outcome).toEqual({ kind: "exit", code: 7 });
  });

  it("passes standard output and standard error in the order they arrive", async () => {
    const script = [
      'process.stdout.write("out 1\\n");',
      'setTimeout(() => process.stderr.write("err 1\\n"), 150);',
      'setTimeout(() => process.stdout.write("out 2\\n"), 300);',
    ].join("");
    const run = await runNode(script);
    expect(run.outcome).toEqual({ kind: "exit", code: 0 });
    expect(run.chunks.join("")).toBe("out 1\nerr 1\nout 2\n");
    expect(run.chunks.every((c: string) => typeof c === "string")).toBe(true);
  });

  it("does not split a character that arrives in two chunks", async () => {
    const script = [
      "process.stdout.write(Buffer.from([0xc3]));",
      "setTimeout(() => process.stdout.write(Buffer.from([0xa9, 0x0a])), 150);",
    ].join("");
    expect((await runNode(script)).chunks.join("")).toBe("é\n");
  });

  it("runs from the root", async () => {
    const run = await runNode("process.stdout.write(process.cwd())");
    expect(run.chunks.join("")).toBe(realpathSync(root));
  });

  // Limit: the child reads standard input to the end and must see the end without anyone ending it. If the implementation gave the child the
  // standard input of the test process ("inherit"), this test would still pass whenever that input is itself at its end (a closed or empty
  // input, as under CI); it fails for "inherit" only when the test process has an open input. The brief fixes "closed", not how it is made.
  it("closes standard input", async () => {
    const run = await runNode('process.stdin.on("end", () => process.stdout.write("closed")); process.stdin.resume();');
    expect(run.chunks.join("")).toBe("closed");
  });

  it("reports a child ended by a signal with the name of the signal", async () => {
    expect((await runNode('process.kill(process.pid, "SIGTERM")')).outcome).toEqual({ kind: "signal", name: "SIGTERM" });
  });

  it("reports a command that does not exist as not started", async () => {
    const chunks: string[] = [];
    const outcome = await nodeIo(root).run(path.join(root, "no-such-command"), [], (chunk: string) => {
      chunks.push(chunk);
    });
    expect(outcome).toEqual({ kind: "not-started" });
    expect(chunks).toEqual([]);
  });
});
