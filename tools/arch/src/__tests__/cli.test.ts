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
  it("runs the command of its arguments in the working directory and sets the exit code", async () => {
    const lines: string[] = [];
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      lines.push(String(chunk));
      return true;
    });
    process.argv = ["node", "cli.ts", "unknown"];
    await import("../cli.ts");
    expect(lines).toEqual(usageLines("arch", commands).map((line) => `${line}\n`));
    expect(process.exitCode).toBe(2);
  });
});
