import { afterEach, describe, expect, it, vi } from "vitest";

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
    expect(lines).toEqual(["usage: gate freeze <input.json> | gate pr-scope <input.json>\n"]);
    expect(process.exitCode).toBe(2);
  });
});
