import { spawn } from "node:child_process";
import { closeSync, openSync, writeFileSync } from "node:fs";
import { constants } from "node:os";

export interface Result {
  readonly code: number;
  readonly lines: number;
  readonly failure?: string;
}

// Node treats delays above the signed 32-bit limit as one millisecond.
export const deadline = (ms: number, stop: () => void): (() => void) => {
  const limit = 2 ** 31 - 1;
  let timer: NodeJS.Timeout;
  const schedule = (left: number) => {
    timer = left > limit ? setTimeout(() => schedule(left - limit), limit) : setTimeout(stop, left);
  };
  schedule(ms);
  return () => clearTimeout(timer);
};

export const execute = (command: string, cwd: string, env: NodeJS.ProcessEnv, log: string, timeout: number): Promise<Result> =>
  new Promise((resolve) => {
    let fd: number | undefined;
    let lines = 0;
    let partial = false;
    let failed = false;
    const finish = (code: number, failure?: string) => {
      if (fd !== undefined) {
        try {
          closeSync(fd);
        } catch {
          failed = true;
        }
      }
      const reason = failed ? "log write failed" : failure;
      resolve({ code, lines: lines + Number(partial), ...(reason && { failure: reason }) });
    };
    try {
      fd = openSync(log, "w");
    } catch {
      failed = true;
    }
    const output = (chunk: Buffer) => {
      for (const byte of chunk) if (byte === 10) lines++;
      partial = chunk.at(-1) !== 10;
      if (failed || fd === undefined) return;
      try {
        writeFileSync(fd, chunk);
      } catch {
        failed = true;
      }
    };

    let child;
    try {
      child = spawn("sh", ["-c", command], { cwd, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch {
      finish(127, "sh failed to start");
      return;
    }
    let timedOut = false;
    const pid = child.pid;
    const cancel = pid === undefined ? () => undefined : deadline(timeout * 1000, () => {
      timedOut = true;
      try {
        process.kill(-pid, "SIGKILL");
      } catch {
        // The process group may have exited before the close event.
      }
      // A descendant that left the group may keep the pipes open; the deadline must still return.
      child.stdout.destroy();
      child.stderr.destroy();
    });
    for (const stream of [child.stdout, child.stderr]) {
      stream.on("data", output);
      stream.on("error", () => { failed = true; });
    }
    let started = true;
    child.on("error", () => { started = false; });
    child.on("close", (code, signal) => {
      cancel();
      if (!started) finish(127, "sh failed to start");
      else if (timedOut) finish(124, "timeout");
      else if (signal) finish(128 + constants.signals[signal], signal);
      else finish(Number(code));
    });
  });
