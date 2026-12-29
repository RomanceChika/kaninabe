import { ChildProcess } from "node:child_process";
import { channel } from "node:diagnostics_channel";
import { closeSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout } from "node:timers/promises";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { deadline, execute } from "../../brief-run/runner.ts";

// A delayed disk error can first surface on close. Keep the real close even in that case.
vi.mock(import("node:fs"), async (original) => {
  const fs = await original();
  return { ...fs, closeSync: vi.fn(fs.closeSync) };
});

const folder = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "runner-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const go = (command: string, { env = process.env, timeout = 5, dir = folder() } = {}) => execute(command, dir, env, path.join(dir, "log"), timeout);

describe("execute", () => {
  it.each([
    ["counts a last line without its end", "printf 'one\\ntwo'; exit 5", { code: 5, lines: 2 }, "one\ntwo"],
    ["counts a line that comes in two parts once", "printf o; sleep 0.2; echo ne", { code: 0, lines: 1 }, "one\n"],
    ["reads both outputs, and keeps each part of them in the log", "echo a; sleep 0.2; echo b >&2", { code: 0, lines: 2 }, "a\nb\n"],
    ["names the signal", "kill -TERM $$", { code: 143, lines: 0, failure: "SIGTERM" }, ""],
  ])("%s", async (_name, command, result, log) => {
    const dir = folder();
    expect([await go(command, { dir }), readFileSync(path.join(dir, "log"), "utf8")]).toEqual([result, log]);
  });

  it("keeps the end of a large output, and what the command writes to stderr after it", async () => {
    const dir = folder();
    const result = await go("head -c 1100000 /dev/zero | tr '\\000' x; echo tail; sleep 0.2; printf problem >&2", { dir });
    const log = readFileSync(path.join(dir, "log"), "utf8");
    expect([result, log.length, log.slice(-13), log.startsWith("x".repeat(1_100_000))]).toEqual([{ code: 0, lines: 2 }, 1_100_012, "xtail\nproblem", true]);
  });

  it("stops the whole group at the deadline, so that a child does not write later", async () => {
    const dir = folder();
    expect(await go("(sleep 2; touch late) & wait", { timeout: 1, dir })).toEqual({ code: 124, lines: 0, failure: "timeout" });
    await setTimeout(2000);
    expect(readdirSync(dir)).toEqual(["log"]);
  });

  it("returns at the deadline when the shell has ended and a process that left the group holds the pipe", async () => {
    const start = performance.now();
    expect(await go("setsid sleep 4 &", { timeout: 1 })).toEqual({ code: 124, lines: 0, failure: "timeout" });
    expect(performance.now() - start).toBeLessThan(3000);
  });

  it("closes the input, and stops the timer of its deadline, which would keep the program alive", async () => {
    const [started, stopped] = [vi.spyOn(globalThis, "setTimeout"), vi.spyOn(globalThis, "clearTimeout")];
    onTestFinished(() => void vi.restoreAllMocks());
    expect(await go("sleep 0.2; cat", { timeout: 60 })).toEqual({ code: 0, lines: 0 });
    const timers = started.mock.results.filter((_result, i) => started.mock.calls[i]?.[1] === 60_000).map(({ value }): unknown => value);
    expect(timers.map((timer) => stopped.mock.calls.some(([given]) => given === timer))).toEqual([true]);
  });

  it.each([{ PATH: "missing" }, { A: "bad\0value" }])("reports a shell that does not start: %j", async (env) => {
    expect(await go("true", { env })).toEqual({ code: 127, lines: 0, failure: "sh failed to start" });
  });

  it("reports a log that cannot be opened, one that is full, and one whose close fails", async () => {
    const dir = folder();
    mkdirSync(path.join(dir, "log"));
    const failed = { code: 0, lines: 1, failure: "log write failed" };
    expect(await go("echo lost", { dir })).toEqual(failed);
    expect(await execute("echo full", dir, process.env, "/dev/full", 5)).toEqual(failed);
    const real = await vi.importActual<typeof import("node:fs")>("node:fs");
    vi.mocked(closeSync).mockImplementationOnce((fd) => {
      real.closeSync(fd);
      throw new Error("I/O error on close");
    });
    expect(await go("echo ok")).toEqual(failed);
  });

  it("reports a broken output pipe even when the shell succeeds", async () => {
    const children = channel("child_process");
    const breakPipe = (message: unknown) => {
      const child: unknown = typeof message === "object" && message !== null ? Reflect.get(message, "process") : undefined;
      if (!(child instanceof ChildProcess)) throw new Error("the diagnostics message names no child process");
      child.once("spawn", () => child.stdout?.destroy(new Error("read failed")));
    };
    children.subscribe(breakPipe);
    onTestFinished(() => children.unsubscribe(breakPipe));
    expect(await go("true")).toEqual({ code: 0, lines: 0, failure: "log write failed" });
  });
});

describe("deadline", () => {
  it("fires once after a delay above the limit of one timer and not before, and not once it is cancelled", () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const [stop, cancelled] = [vi.fn(), vi.fn()];
    const limit = 2 ** 31 - 1;
    deadline(limit + 5, stop);
    deadline(1000, cancelled)();
    vi.advanceTimersByTime(limit);
    expect(stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(cancelled).not.toHaveBeenCalled();
  });
});
