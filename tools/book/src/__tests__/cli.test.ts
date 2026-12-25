import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

const cli = fileURLToPath(new URL("../cli.ts", import.meta.url));
const USAGE = "usage: book <book> <modules> <tree> [<base book>]\n";

describe("the command line", () => {
  it("exits 2 with the usage when there are no arguments", () => {
    const child = spawnSync(process.execPath, [cli], { encoding: "utf8" });
    expect([child.status, child.stdout, child.stderr]).toEqual([2, USAGE, ""]);
  });

  // Also exercise the entry point in the Vitest worker, where coverage is collected.
  it("passes the arguments, the streams and the exit code", async () => {
    const { argv, exitCode } = process;
    let written = "";
    let result;
    try {
      process.argv = [process.execPath, cli];
      process.exitCode = undefined;
      vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => {
        written += String(chunk);
        return true;
      });
      await import("../cli.ts");
      result = process.exitCode;
    } finally {
      vi.restoreAllMocks();
      vi.resetModules();
      process.argv = argv;
      process.exitCode = exitCode;
    }
    expect([result, written]).toEqual([2, USAGE]);
  });
});
