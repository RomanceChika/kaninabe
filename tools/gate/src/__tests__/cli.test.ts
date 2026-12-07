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
    expect(lines).toEqual(["usage: gate <freeze|pr-scope|review-record|collect|basis> <input.json>\n"]);
    expect(process.exitCode).toBe(2);
  });

  it("runs collect with the real interface of git", async () => {
    const lines: string[] = [];
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      lines.push(String(chunk));
      return true;
    });
    process.argv = ["node", "cli.ts", "collect", "no-such-request.json"];
    await import("../cli.ts");
    expect(lines).toEqual(["gate: could not run (the request file is not there)\n"]);
    expect(process.exitCode).toBe(2);
  });
});
