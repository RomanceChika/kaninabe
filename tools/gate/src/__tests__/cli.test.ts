import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { repos } from "../collect/__tests__/repo.ts";
import { pr, tables, writeRequest } from "./judge-repo.ts";
import { GATE_USAGE } from "./usage.ts";

vi.mock("../ready.table.ts", async (load) => (await import("./not-asked.ts")).withMadeUp(await load<object>()));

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
    expect(lines).toEqual(GATE_USAGE.map((line) => `${line}\n`));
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

  describe("runs judge in the working directory with the real interface of git (brief S0-2b4a, 4.6)", () => {
    const make = repos();
    const lines: string[] = [];
    const judgeIn = async (repo: ReturnType<typeof make>, base: string, head: string): Promise<void> => {
      writeRequest(repo, base, head);
      lines.length = 0;
      vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
        lines.push(String(chunk).trimEnd());
        return true;
      });
      vi.spyOn(process, "cwd").mockReturnValue(repo.dir);
      process.argv = ["node", "cli.ts", "judge", "request.json"];
      await import("../cli.ts");
    };

    it("is green, exit 0, on a PR that every gate calls green", async () => {
      const repo = make();
      tables(repo);
      const [base, head] = pr(repo);
      await judgeIn(repo, base, head);
      expect(lines.at(-1)).toBe("gate judge: green");
      expect(process.exitCode).toBe(0);
    });

    it("is red, exit 1, on a PR with a finding", async () => {
      const repo = make();
      tables(repo);
      const [base, head] = pr(repo, { without: "intent" });
      await judgeIn(repo, base, head);
      expect(lines.at(-1)).toBe("gate judge: red");
      expect(process.exitCode).toBe(1);
    });
  });

  describe("runs carry in the working directory (brief GT-1, item 8.1)", () => {
    const SOURCE = "framework/adapters/postgrest/testing/closed-surface.mts";
    const DEST = "tools/closed-surface/closed-surface.mts";
    const input = (object: string): string =>
      JSON.stringify({
        kind: "carry", paths: [DEST], bookSections: [], changedLines: 3, reviewerLines: 2, sizeClass: "carry",
        carry: { changes: [{ path: DEST, status: "A", mode: "100644", object }], sources: [{ path: SOURCE, mode: "100644", object: "1".repeat(40) }], occupied: [] },
      });
    const dirs: string[] = [];
    afterEach(() => {
      for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
    });
    const carryIn = async (text: string): Promise<{ lines: string[]; code: number | string | null | undefined }> => {
      const dir = mkdtempSync(path.join(tmpdir(), "gate-carry-"));
      dirs.push(dir);
      mkdirSync(path.join(dir, "tools/gate/fixtures"), { recursive: true });
      writeFileSync(path.join(dir, "tools/gate/fixtures/carry-moves.json"), readRoot("tools/gate/fixtures/carry-moves.json"));
      writeFileSync(path.join(dir, "input.json"), text);
      const lines: string[] = [];
      vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
        lines.push(String(chunk).trimEnd());
        return true;
      });
      vi.spyOn(process, "cwd").mockReturnValue(dir);
      process.argv = ["node", "cli.ts", "carry", "input.json"];
      await import("../cli.ts");
      return { lines, code: process.exitCode };
    };

    it("exits 0 on an input whose destination is the source byte for byte", async () => {
      const a = await carryIn(input("1".repeat(40)));
      expect(a.lines).toEqual(["gate carry: green"]);
      expect(a.code).toBe(0);
    });

    it("exits 1 on an input whose destination differs from the source", async () => {
      const a = await carryIn(input("2".repeat(40)));
      expect(a.lines[0]).toMatch(new RegExp(`^carry-differs ${DEST}: `));
      expect(a.lines.at(-1)).toBe("gate carry: 1 finding(s)");
      expect(a.code).toBe(1);
    });
  });
});
