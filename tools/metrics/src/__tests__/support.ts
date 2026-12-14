import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, vi } from "vitest";
import { main } from "../main.ts";

const roots: string[] = [];
afterEach(() => {
  vi.unstubAllEnvs();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

export const temporary = (): string => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "metrics-")));
  roots.push(root);
  return root;
};

// Never inherit the caller's repository, index, identity or Git configuration.
export const env = {
  PATH: process.env.PATH ?? "",
  HOME: "/nonexistent",
  XDG_CONFIG_HOME: "/nonexistent",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.com",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.com",
  GIT_AUTHOR_DATE: "2020-01-01T00:00:00Z",
};

export const git = (cwd: string, args: string[], date = "2026-12-01T08:00:00Z"): string =>
  execFileSync("git", args, { cwd, env: { ...env, GIT_COMMITTER_DATE: date }, encoding: "utf8", stdio: "pipe" }).trimEnd();

export const started = "Started: 2026-12-01T09:00Z";
export const record = (id: string, rounds: readonly unknown[] = []) => ({ record: 1, id, unit: id, kind: "stopper", rounds });

export const repo = () => {
  const cwd = temporary();
  git(cwd, ["init", "-q", "-b", "dev"]);
  const write = (file: string, text: string): void => {
    const target = path.join(cwd, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, text);
  };
  const unit = (id: string, brief: string | null = started, rounds: readonly unknown[] = []): void => {
    write(`records/${id}.json`, JSON.stringify(record(id, rounds)));
    if (brief !== null) write(`docs/handoffs/${id}.md`, `# ${id}\n\nVersion 1.\n\n${brief}\n\nKind: stopper\n`);
  };
  const commit = (date: string): void => {
    git(cwd, ["add", "-A"]);
    git(cwd, ["commit", "-qm", "fixture", "--allow-empty"], date);
  };
  commit("2026-12-01T08:00:00Z");
  return { cwd, write, unit, commit };
};

export const run = (cwd: string, ...argv: string[]) => {
  // The tool's own git must not read the developer's configuration either (for example `log.follow`).
  vi.stubEnv("GIT_CONFIG_GLOBAL", "/dev/null");
  vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1");
  const out: string[] = [];
  const err: string[] = [];
  const code = main(argv, { cwd, out: (text) => out.push(text), err: (text) => err.push(text) });
  return { code, stdout: out.join(""), stderr: err.join("") };
};

export const report = (...lines: string[]) => ({ code: 0, stdout: lines.join("\n") + "\n", stderr: "" });
export const emptyTotals = ["total causes none", "over-target none"];
export const plain = (id: string, time: string): string =>
  `${id} brief-versions 0 full-rounds 0 lead-time ${time} over-target no causes none`;
