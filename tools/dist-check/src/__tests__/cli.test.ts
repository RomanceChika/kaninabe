import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { fixture, fixtureFile, root } from "./support.ts";

const cli = fileURLToPath(new URL("../cli.ts", import.meta.url));
const args = (name: string): string[] => [fixtureFile(name, "routes.json"), root("arch/v3/module-tree.json"), fixtureFile(name, "book.md"), "1", fixture(name)];

const cases = [
  { name: "pkg-ok", code: 0, out: "dist-check: green\n" },
  {
    name: "pkg-missing-target",
    code: 1,
    out: "dist-check: route generate (target cli, since 1) is not served at stage 1: its target cli (compiler/cli) is not in the tree\ndist-check: 1 finding(s)\n",
  },
  {
    name: "pkg-resolves-into-tree",
    code: 1,
    out: "dist-check: route generate (target cli, since 1) is not served at stage 1: it exited with 1\ndist-check: 1 finding(s)\n",
  },
];

describe("the command line, on the packages that are kept as fixtures", () => {
  it.each(cases)("runs node cli.ts on $name", ({ name, code, out }) => {
    const child = spawnSync(process.execPath, [cli, ...args(name)], { encoding: "utf8" });
    expect([child.status, child.stdout, child.stderr]).toEqual([code, out, ""]);
  });

  // Also exercise the entry point in the Vitest worker, where coverage is collected.
  it.each(cases)("passes the arguments, the streams and the exit code for $name", async ({ name, code, out }) => {
    const { argv, exitCode } = process;
    const written: string[] = [];
    let result;
    try {
      process.argv = [process.execPath, cli, ...args(name)];
      process.exitCode = undefined;
      vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => Boolean(written.push(String(chunk))));
      await import("../cli.ts");
      result = process.exitCode;
    } finally {
      vi.restoreAllMocks();
      vi.resetModules();
      process.argv = argv;
      process.exitCode = exitCode;
    }
    expect(result).toBe(code);
    expect(written.join("")).toBe(out);
  });

  it("exits 2 with no verdict when the tree is not there", () => {
    const child = spawnSync(process.execPath, [cli, ...args("pkg-ok").slice(0, 4), root("no-such-folder")], { encoding: "utf8" });
    expect([child.status, child.stdout, child.stderr]).toEqual([2, "", "dist-check: cannot read the package.json of the tree\n"]);
  });
});
