import { afterEach, describe, expect, it, vi } from "vitest";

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
    expect(chunks.join("").split("\n")[0]).toBe("usage: quiet <row> [arguments]");
    expect(process.exitCode).toBe(2);
  });
});
