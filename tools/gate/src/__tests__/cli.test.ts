import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { REPOSITORY, repos } from "../collect/__tests__/repo.ts";
import { pr, tables } from "./judge-repo.ts";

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
    expect(lines).toEqual(["usage: gate <freeze|pr-scope|review-record|collect|basis|judge> <input.json>\n"]);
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
      writeFileSync(path.join(repo.dir, "request.json"), JSON.stringify({ base, head, repository: REPOSITORY, pr: 7, out: path.join(repo.outs, "out") }));
      writeFileSync(path.join(repo.dir, "architecture.json"), readRoot("architecture.json"));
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
});
