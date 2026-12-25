import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { expectNoVerdict, run } from "./support.ts";

const cli = fileURLToPath(new URL("../cli.ts", import.meta.url));

describe("the command line", () => {
  it("exits 2 for a command that is not in the table", () => {
    expectNoVerdict(run(["no-such", "x"], {}));
  });

  it("exits 2 for the wrong number of arguments", () => {
    expectNoVerdict(run(["notes"], {}));
    expectNoVerdict(run(["m.json"], {}));
    expectNoVerdict(run(["m.json", "tree", "rep.json", "extra"], {}));
  });

  it("exits 2 when a file is not there", () => {
    expectNoVerdict(run(["notes", "tree"], {}));
  });

  it("returns exit 2 from the entry point when there are no arguments", async () => {
    const { argv, exitCode } = process;
    let result;
    try {
      process.argv = [process.execPath, cli];
      process.exitCode = undefined;
      vi.spyOn(process.stdout, "write").mockImplementation(() => true);
      vi.spyOn(process.stderr, "write").mockImplementation(() => true);
      await import("../cli.ts");
      result = process.exitCode;
    } finally {
      vi.restoreAllMocks();
      vi.resetModules();
      process.argv = argv;
      process.exitCode = exitCode;
    }
    expect(result).toBe(2);
  });
});
