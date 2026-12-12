import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usageLines } from "../../../shared/src/commands.ts";
import { commands } from "../commands.table.ts";

const argv = process.argv;

afterEach(() => {
  process.argv = argv;
  process.exitCode = undefined;
  vi.resetModules();
  vi.restoreAllMocks();
});

describe("cli", () => {
  it("prints the usage and sets the exit code 2 when no row is given", async () => {
    const chunks: string[] = [];
    vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => {
      chunks.push(String(chunk));
      return true;
    });
    process.argv = ["node", "cli.ts"];
    await import("../cli.ts");
    expect(chunks.join("").split("\n")[0]).toBe(usageLines("quiet", commands)[0]);
    expect(process.exitCode).toBe(2);
  });

  it("takes the folder it was started in as the repository root", () => {
    const start = mkdtempSync(path.join(tmpdir(), "quiet-cli-"));
    try {
      const cli = fileURLToPath(new URL("../cli.ts", import.meta.url));
      spawnSync(process.execPath, [cli, "v3:arch"], { cwd: start, encoding: "utf8" });
      expect(existsSync(path.join(start, ".build", "logs", "v3-arch.log"))).toBe(true);
    } finally {
      rmSync(start, { recursive: true, force: true });
    }
  });
});
