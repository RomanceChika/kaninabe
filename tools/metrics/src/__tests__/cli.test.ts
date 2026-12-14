import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { emptyTotals, env, plain, repo, report, run } from "./support.ts";

const contents = (root: string): Map<string, Buffer> => {
  const files = new Map<string, Buffer>();
  const visit = (dir: string): void => {
    for (const entry of readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (file === ".git") continue;
      if (entry.isDirectory()) visit(file);
      else files.set(file, readFileSync(path.join(root, file)));
    }
  };
  visit("");
  return files;
};

describe("work tree", () => {
  it.each([".", "docs/handoffs"])("reads root records from %s without changing any files, including ignored files", (dir) => {
    const r = repo();
    r.unit("A");
    r.write(".gitignore", ".build/\n");
    r.commit("2026-12-01T11:05:00Z");
    r.write(".build/logs/metrics.log", "previous output\n");
    r.write("untracked.txt", "keep me\n");
    const before = contents(r.cwd);
    const cwd = path.join(r.cwd, dir);
    for (const args of [[], ["--unit", "A"]]) {
      expect(run(cwd, ...args)).toEqual(report(plain("A", "2:05"), ...emptyTotals));
      expect(contents(r.cwd)).toEqual(before);
    }
  });
});

describe("metrics CLI", () => {
  const cli = fileURLToPath(new URL("../cli.ts", import.meta.url));
  const cases = [
    { id: "A", ...report(plain("A", "0:45"), ...emptyTotals) },
    { id: "missing", code: 2, stdout: "", stderr: expect.stringMatching(/^metrics: .+/) },
  ];

  it.each(cases)("runs node cli.ts --unit $id in the fixture", ({ id, code, stdout, stderr }) => {
    const r = repo();
    r.unit("A");
    r.unit("B");
    r.commit("2026-12-01T09:45:00Z");
    const child = spawnSync(process.execPath, [cli, "--unit", id], { cwd: r.cwd, env, encoding: "utf8" });
    expect(child.status, child.stderr).toBe(code);
    expect(child.stdout).toEqual(stdout);
    expect(child.stderr).toEqual(stderr);
  });

  // Also exercise the entry point in the Vitest worker, where coverage is collected.
  it.each(cases)("passes the current directory, arguments, streams and exit code for $id", async ({ id, code, stdout, stderr }) => {
    const r = repo();
    r.unit("A");
    r.unit("B");
    r.commit("2026-12-01T09:45:00Z");
    const { argv, exitCode } = process;
    const out: string[] = [];
    const err: string[] = [];
    let result;
    try {
      process.argv = [process.execPath, cli, "--unit", id];
      process.exitCode = undefined;
      vi.spyOn(process, "cwd").mockReturnValue(r.cwd);
      vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => Boolean(out.push(String(chunk))));
      vi.spyOn(process.stderr, "write").mockImplementation((chunk: string | Uint8Array) => Boolean(err.push(String(chunk))));
      await import("../cli.ts");
      result = process.exitCode;
    } finally {
      vi.restoreAllMocks();
      vi.resetModules();
      process.argv = argv;
      process.exitCode = exitCode;
    }
    expect(result).toBe(code);
    expect(out.join("")).toEqual(stdout);
    expect(err.join("")).toEqual(stderr);
  });
});
