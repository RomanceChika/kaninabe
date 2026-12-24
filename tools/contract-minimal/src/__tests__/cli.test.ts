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
    vi.spyOn(console, "log").mockImplementation((line: unknown) => {
      lines.push(String(line));
    });
    process.argv = ["node", "cli.ts", "only-one"];
    await import("../cli.ts");
    expect(lines).toEqual(usageLines("contract-minimal", commands));
    expect(process.exitCode).toBe(2);
  });
});
