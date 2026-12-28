import { GATE_USAGE } from "./usage.ts";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, onTestFinished } from "vitest";
import { gitIn } from "../collect/__tests__/repo.ts";
import { briefText } from "./judge-repo.ts";

const cli = path.resolve(import.meta.dirname, "brief-run-entry.ts");
export const facts = ["--items", "7"];
export const touch = 'touch "$MARK"';

type Entry = [command: string, expected?: string, when?: string];

export const brief = (seven: Entry[], eight: Entry[] = [["true"]]): string => {
  const lines = [
    "## 7. Facts",
    ...seven.map(([cmd, expected = "exit 0"]) =>
      `- command: \`${cmd}\`\n  expected: ${expected}\n  measured: exit 0`),
    "## 8. Done when",
    ...eight.map(([cmd, expected = "exit 0", when = "planning"], i) =>
      `${i + 1}. command: \`${cmd}\`\n   expected: ${expected}\n   fails when: command fails\n   when: ${when}`),
  ];
  return briefText().replace(/## 7\. Facts[^]*?(?=## 9\.)/, () => lines.join("\n") + "\n");
};

export const tree = (bytes: string | Buffer, file = "ST-99.md", git = true) => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "brief-run-")));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  if (git) gitIn(root, ["init", "-q"]);
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, bytes);
  const mark = path.join(root, "ran");
  const markArgs = ["--var", "MARK=" + mark];
  const logs = ".build/logs/brief-run/" + path.basename(file, ".md");
  const digest = "brief-run sha256 " + createHash("sha256").update(readFileSync(target)).digest("hex");

  const run = (args: string[], cwd = root, limit = false) => {
    const argv = [cli, "brief-run", ...args];
    // Make the kernel return EFBIG on a full log instead of terminating Node with SIGXFSZ.
    // The limit applies to regular files in the child only, leaving stdout and stderr pipes alone.
    const limited = ["--fsize=4096", "--", process.execPath,
      "--import=data:text/javascript,process.on('SIGXFSZ',()=>{})", ...argv];
    const result = spawnSync(limit ? "prlimit" : process.execPath, limit ? limited : argv, {
      cwd, encoding: "utf8", timeout: 10000, input: "must not reach cat\n",
      env: { KANINABE_ST56_PROBE: "1", PATH: process.env.PATH, HOME: root, GIT_CEILING_DIRECTORIES: path.dirname(root) },
    });
    if (result.error) throw result.error;
    const output = result.stdout + result.stderr;
    return { code: result.status, output, lines: output.trimEnd().split("\n") };
  };

  const stopped = (args: string[], sha: "required" | "optional" | "absent" = "required") => {
    const { code, output, lines } = run(args);
    expect(code).toBe(2);
    expect(existsSync(mark)).toBe(false);
    expect(output).not.toMatch(/^[^\n]*[78]\.\d+\b.*\b(green|red|unjudged)\b/m);
    if (sha === "absent") expect(output).not.toContain("brief-run sha256");
    if (sha === "required") {
      expect(lines[0]).toBe(digest);
      for (const line of GATE_USAGE) expect(lines).not.toContain(line);
    }
  };

  const stop = (args: string[], control: {
    sha?: "required" | "optional" | "absent";
    source?: string;
    options?: string[];
    repair?: () => void;
  } = {}) => {
    stopped(args, control.sha);
    if (!git) gitIn(root, ["init", "-q"]);
    control.repair?.();
    if (control.source !== undefined) writeFileSync(target, control.source);
    const result = run([file, ...markArgs, ...(control.options ?? [])]);
    expect(result.code).toBe(0);
    expect(existsSync(mark)).toBe(true);
  };

  const check = (result: ReturnType<typeof run>, code: number, rows: Row[]): string[] => {
    expect(result.code).toBe(code);
    const [first, ...entries] = result.lines;
    expect(first).toBe(digest);
    expect(entries).toHaveLength(rows.length);
    const paths = rows.map(([id, verdict, status, content], i) => {
      const line = String(entries[i]);
      const start = line.search(/(?<![\w./-])\.build\/logs\/brief-run\//);
      expect(line.slice(start).startsWith(logs + "/"), line).toBe(true);
      expect(start, line).toBeGreaterThan(0);
      const prefix = line.slice(0, start);
      expect(prefix.match(/[78]\.\d+|\b(?:green|red|unjudged)\b/g)).toEqual([id, verdict]);
      const fields = prefix.slice(prefix.indexOf(verdict) + verdict.length).match(/\d+/g);
      if (status !== undefined && content !== undefined) {
        const count = content === "" ? 0 : content.replace(/\n$/, "").split("\n").length;
        expect(fields, line).toEqual([String(status), String(count)]);
      }
      const relative = line.slice(start).split(/\s/, 1)[0] ?? "";
      expect(path.normalize(relative)).toBe(relative);
      expect(path.basename(relative).match(/\d+/g)).toEqual(id.split("."));
      const log = path.join(root, relative);
      if (content !== undefined) expect(readFileSync(log, "utf8")).toBe(content);
      return log;
    });
    expect(new Set(paths).size).toBe(rows.length);
    return paths;
  };

  return { root, file, logs, digest, run, check, stop, markArgs };
};

export type Row = [id: string, verdict: "green" | "red" | "unjudged", status?: number, content?: string];
