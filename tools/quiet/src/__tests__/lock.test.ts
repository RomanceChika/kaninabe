import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { main } from "../main.ts";
import { nodeIo } from "../node-io.ts";
import { exits, fixture, lockOf, logOf, LOGS, runMain } from "./support.ts";
import type { Script } from "./support.ts";

const SIDE = ".build/logs/v3-test.json";
const LOCK = lockOf("v3:test");
const KEY = [`mkdirp ${LOGS}`, `createExclusive ${LOCK}`, `remove ${SIDE}`, "run npx", `write ${logOf("v3:test")}`, `remove ${LOCK}`];
const SIGNAL: Script = { chunks: ["cut\n"], outcome: { kind: "signal", name: "SIGINT" } };
const NOT_STARTED: Script = { chunks: [], outcome: { kind: "not-started" } };

const refusal = (row: string): string => {
  const lock = lockOf(row);
  return `quiet: ${row} is already running, or an earlier run was killed (lock ${lock}; delete that file when no quiet of this row is running)\n`;
};

describe("the side file of an earlier run is never read (row 14)", () => {
  it("hands the parser no side text when the command writes none, and removes the old report", async () => {
    const files = { [SIDE]: fixture("vitest-green.json") };
    const { fake } = await runMain(["v3:test"], { script: exits(1, ["boom\n"]), files });
    expect(fake.lines().map((l: string) => l.trim())).toContain("report not readable");
    expect(fake.files.has(SIDE)).toBe(false);
    expect(fake.calls).toContain(`remove ${SIDE}`);
  });

  it("does not have the old report in place while the command runs", async () => {
    const files = { [SIDE]: fixture("vitest-green.json") };
    const { fake } = await runMain(["v3:test"], { script: exits(0), files });
    expect(fake.during).not.toContain(SIDE);
  });

  it("reads the report that this run wrote, after the command ran", async () => {
    const script: Script = { chunks: [], outcome: { kind: "exit", code: 0 }, writes: { [SIDE]: fixture("vitest-green.json") } };
    const { fake } = await runMain(["v3:test"], { script });
    expect(fake.calls.indexOf(`read ${SIDE}`)).toBeGreaterThan(fake.calls.indexOf("run npx"));
    expect(fake.stdout()).toContain("3 passed, 0 failed");
  });

  it("removes no side file for a row that has none", async () => {
    const { fake } = await runMain(["v3:arch"], { script: exits(0) });
    expect(fake.calls.filter((c: string) => c.startsWith("remove "))).toEqual([`remove ${lockOf("v3:arch")}`]);
  });
});

describe("the order of a run (row 14)", () => {
  it("makes the folder, takes the lock, removes the side file, starts the command, writes the log, removes the lock", async () => {
    const { fake } = await runMain(["v3:test"], { script: exits(0) });
    expect(fake.calls.filter((c: string) => KEY.includes(c))).toEqual(KEY);
  });

  it("fills the lock with the process id of this quiet, and has the lock in place while the command runs", async () => {
    const { fake } = await runMain(["v3:test"], { script: exits(0) });
    expect(fake.created.get(LOCK)).toBe("4242");
    expect(fake.during).toContain(LOCK);
  });

  it("takes the lock of the row only, one file per row", async () => {
    const { fake } = await runMain(["legacy:test"], { script: exits(0) });
    expect(fake.calls.filter((c: string) => c.startsWith("createExclusive "))).toEqual([`createExclusive ${lockOf("legacy:test")}`]);
  });
});

describe("a lock that exists (row 14)", () => {
  it.each([["a live process id", "4242"], ["a dead process id", "999999999"], ["nothing", ""]])(
    "exits 2 with the message, runs nothing and leaves everything as it was, when the lock holds %s",
    async (_name: string, content: string) => {
      const files = { [LOCK]: content, [SIDE]: fixture("vitest-green.json"), [logOf("v3:test")]: "old log" };
      const { code, fake } = await runMain(["v3:test"], { script: exits(0), files });
      expect(code).toBe(2);
      expect(fake.stdout()).toBe(refusal("v3:test"));
      expect(fake.ran).toEqual([]);
      expect(Object.fromEntries(fake.files)).toEqual(files);
      expect(fake.calls.filter((c: string) => /^(write|remove|run) /.test(c))).toEqual([]);
      expect(fake.calls).not.toContain(`read ${LOCK}`);
    },
  );

  it("does not block another row", async () => {
    const { code, fake } = await runMain(["v3:arch"], { script: exits(0), files: { [LOCK]: "4242" } });
    expect(code).toBe(0);
    expect(fake.files.get(LOCK)).toBe("4242");
    expect(fake.ran.length).toBe(1);
  });

  it("is not blocked by the lock of a run that has ended: two runs one after the other both run", async () => {
    const first = await runMain(["install"], { script: exits(0) });
    const second = await runMain(["install"], { script: exits(0), files: Object.fromEntries(first.fake.files) });
    expect(second.code).toBe(0);
    expect(second.fake.ran.length).toBe(1);
  });
});

describe("the lock is gone when the run ends (row 14)", () => {
  it.each([
    ["a green run", { ...exits(0, ["ok\n"]), writes: { [SIDE]: fixture("vitest-green.json") } }, 0],
    ["a run that exits 0 and is not green", exits(0, ["ok\n"]), 1],
    ["a red run", exits(1, ["bad\n"]), 1],
    ["a run ended by a signal", SIGNAL, 1],
    ["a command that cannot start", NOT_STARTED, 2],
  ])("after %s", async (_name: string, script: Script, expected: number) => {
    const { code, fake } = await runMain(["v3:test"], { script });
    expect(code).toBe(expected);
    expect(fake.files.has(LOCK)).toBe(false);
    expect(fake.calls.at(-1)).toBe(`remove ${LOCK}`);
    expect(fake.during).toContain(LOCK);
  });

  it("writes no log, but removes the side file and the lock, when the command cannot start", async () => {
    const { fake } = await runMain(["v3:test"], { script: NOT_STARTED, files: { [SIDE]: "old" } });
    expect(fake.calls.filter((c: string) => KEY.includes(c))).toEqual([`mkdirp ${LOGS}`, `createExclusive ${LOCK}`, `remove ${SIDE}`, "run npx", `remove ${LOCK}`]);
    expect(fake.files.size).toBe(0);
  });
});

describe("a lock that cannot be taken for another reason than `exists` (row 14)", () => {
  const files = { [SIDE]: fixture("vitest-green.json"), [logOf("v3:test")]: "old log" };

  it("prints the one line, exits 2, runs nothing, writes nothing and never says `already running`", async () => {
    const { code, fake } = await runMain(["v3:test"], { script: exits(0), files, lockFailure: "EACCES: permission denied" });
    expect(code).toBe(2);
    expect(fake.stdout()).toBe(`quiet: could not take the lock ${LOCK} (EACCES: permission denied)\n`);
    expect(fake.stdout()).not.toContain("already running");
    expect(fake.ran).toEqual([]);
    expect(Object.fromEntries(fake.files)).toEqual(files);
    expect(fake.calls.filter((c: string) => /^(write|remove|run) /.test(c))).toEqual([]);
  });

  it("puts a reason with a line feed on one line", async () => {
    const { code, fake } = await runMain(["v3:test"], { script: exits(0), lockFailure: "disk\nfull" });
    expect(code).toBe(2);
    expect(fake.lines()).toHaveLength(1);
    expect(fake.lines()[0]).toMatch(/^quiet: could not take the lock \S+ \(.*disk.*full.*\)$/);
  });
});

describe("a log folder that cannot be made (row 14)", () => {
  const files = { [SIDE]: fixture("vitest-green.json"), [logOf("v3:test")]: "old log" };

  it("prints the one line of a lock that cannot be taken, exits 2, runs nothing and writes nothing", async () => {
    const { code, fake } = await runMain(["v3:test"], { script: exits(0), files, folderFailure: "ENOTDIR: not a directory" });
    expect(code).toBe(2);
    expect(fake.lines()).toEqual([`quiet: could not take the lock ${LOCK} (ENOTDIR: not a directory)`]);
    expect(fake.stdout()).not.toContain("already running");
    expect(fake.ran).toEqual([]);
    expect(Object.fromEntries(fake.files)).toEqual(files);
    expect(fake.calls.filter((c: string) => /^(write|remove|run|createExclusive) /.test(c))).toEqual([]);
  });

  it("puts a reason with a line feed on one line", async () => {
    const { code, fake } = await runMain(["v3:test"], { script: exits(0), folderFailure: "no\nfolder" });
    expect(code).toBe(2);
    expect(fake.lines()).toHaveLength(1);
    expect(fake.lines()[0]).toMatch(/^quiet: could not take the lock \S+ \(.*no.*folder.*\)$/);
  });
});

describe("a log folder that cannot be made, over the real Io (row 14)", () => {
  let root = "";

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "quiet-lock-"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const lines = async (): Promise<{ code: number; printed: string[] }> => {
    const printed: string[] = [];
    const io = { ...nodeIo(root), out: (text: string) => void printed.push(text) };
    const code = await main(["v3:arch"], io);
    return { code, printed: printed.join("").split("\n").filter((l: string) => l !== "") };
  };

  it.each([
    ["`.build` is a regular file", (): void => void writeFileSync(path.join(root, ".build"), "x")],
    [
      "`.build/logs` is a regular file",
      (): void => {
        mkdirSync(path.join(root, ".build"));
        writeFileSync(path.join(root, ".build", "logs"), "x");
      },
    ],
  ])("exits 2 with one line that is not `already running` and no stack trace when %s", async (_name: string, arrange: () => void) => {
    arrange();
    const { code, printed } = await lines();
    expect(code).toBe(2);
    expect(printed).toHaveLength(1);
    expect(printed[0]).toMatch(/^quiet: could not take the lock /);
    expect(printed[0]).not.toContain("already running");
    expect(printed[0]).not.toMatch(/\n\s+at /);
  });
});

describe("a log that cannot be written (row 16)", () => {
  const LINE = `quiet: could not write the log ${logOf("v3:test")} (EISDIR: illegal operation on a directory)`;
  const failure = "EISDIR: illegal operation on a directory";

  it.each([
    ["exited 0", exits(0, ["ok\n"])],
    ["exited 1", exits(1, ["boom\n"])],
  ])("prints the one line and exits 2 for a command that %s, whatever the command's exit code was", async (_name: string, script: Script) => {
    const { code, fake } = await runMain(["v3:test"], { script, files: { [SIDE]: fixture("vitest-green.json") }, writeFailure: failure });
    expect(code).toBe(2);
    expect(fake.lines()).toEqual([LINE]);
  });

  it("removes the lock, and prints no summary line and nothing after the one line", async () => {
    const { fake } = await runMain(["v3:test"], { script: exits(0), writeFailure: failure });
    expect(fake.files.has(LOCK)).toBe(false);
    expect(fake.calls.at(-1)).toBe(`remove ${LOCK}`);
    expect(fake.stdout()).not.toContain("v3:test: ok");
    expect(fake.stdout()).not.toContain("failed");
    expect(fake.stdout()).toBe(`${LINE}\n`);
  });

  it("runs no parser: a report that cannot be read is not mentioned", async () => {
    const { fake } = await runMain(["v3:test"], { script: exits(1, ["boom\n"]), writeFailure: failure });
    expect(fake.stdout()).not.toContain("report not readable");
  });

  it("puts a reason with a line feed on one line", async () => {
    const { fake } = await runMain(["v3:test"], { script: exits(0), writeFailure: "disk\nfull" });
    expect(fake.lines()).toHaveLength(1);
    expect(fake.lines()[0]).toMatch(/^quiet: could not write the log \S+ \(.*disk.*full.*\)$/);
  });
});

describe("a log that cannot be written, over the real Io (row 16)", () => {
  let root = "";

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "quiet-log-"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("exits 2 with the one line when the place of the log is a folder, and leaves no lock", async () => {
    mkdirSync(path.join(root, ".build", "logs", "v3-arch.log"), { recursive: true });
    const printed: string[] = [];
    const io = { ...nodeIo(root), env: (): undefined => undefined, out: (text: string) => void printed.push(text) };
    const code = await main(["v3:arch"], io);
    const lines = printed.join("").split("\n").filter((l: string) => l !== "");
    expect(code).toBe(2);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^quiet: could not write the log \.build\/logs\/v3-arch\.log \(.+\)$/);
    expect(lines[0]).not.toMatch(/\n\s+at /);
    expect(existsSync(path.join(root, ".build", "logs", "v3-arch.lock"))).toBe(false);
  });
});
