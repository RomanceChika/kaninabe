import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BASE, brief, tableText, unit } from "./support.ts";

const cli = fileURLToPath(new URL("../cli.ts", import.meta.url));
const made: string[] = [];

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const folder = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "tickets-cli-"));
  made.push(dir);
  return dir;
};

const tree = (): string => {
  const dir = folder();
  mkdirSync(path.join(dir, "arch/v3"), { recursive: true });
  mkdirSync(path.join(dir, "docs/handoffs"), { recursive: true });
  writeFileSync(path.join(dir, "arch/v3/work-units.json"), tableText(unit("A"), unit("L", { stage: 1 })));
  writeFileSync(path.join(dir, "docs/handoffs/A.md"), brief("A"));
  return dir;
};

/** Runs the entry point in this worker over a folder: the arguments, the streams and the exit code are what it was given and what it set. */
const start = async (cwd: string, args: string[]): Promise<{ code: unknown; out: string; err: string }> => {
  const { argv, exitCode } = process;
  const out: string[] = [];
  const err: string[] = [];
  try {
    process.argv = [process.execPath, cli, ...args];
    process.exitCode = undefined;
    vi.spyOn(process, "cwd").mockReturnValue(cwd);
    vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => Boolean(out.push(String(chunk))));
    vi.spyOn(process.stderr, "write").mockImplementation((chunk: string | Uint8Array) => Boolean(err.push(String(chunk))));
    await import("../cli.ts");
    return { code: process.exitCode, out: out.join(""), err: err.join("") };
  } finally {
    vi.restoreAllMocks();
    vi.resetModules();
    process.argv = argv;
    process.exitCode = exitCode;
  }
};

describe("the entry point", () => {
  it("plans from the files of the folder it was started in, and ends 0", async () => {
    const r = await start(tree(), ["sync", "--stage", "0", "--repo", "owner/name", "--base", BASE]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("plan create A title: A: the sentence of A\n");
    expect(r.out).toContain("対象外(後の stage) 1\n");
  });

  it("ends 2 and names --stage when sync is started without it", async () => {
    const r = await start(tree(), ["sync", "--repo", "owner/name", "--base", BASE]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("--stage");
  });

  it("ends 2 for check, with or without --stage, and judges nothing", async () => {
    for (const args of [["check"], ["check", "--stage", "0"]]) {
      const r = await start(tree(), args);
      expect(r.code).toBe(2);
      expect(r.err).toContain(args.length === 1 ? "--stage" : "not implemented");
      expect(r.out).toBe("");
    }
  });

  it("ends 2 for sync --send: not implemented", async () => {
    const r = await start(tree(), ["sync", "--stage", "0", "--repo", "owner/name", "--base", BASE, "--send"]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("not implemented");
  });

  it("ends 2 when the folder has no table", async () => {
    const r = await start(folder(), ["sync", "--stage", "0", "--repo", "owner/name", "--base", BASE]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("is missing");
  });
});
