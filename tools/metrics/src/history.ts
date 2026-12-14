import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const git = (dir: string, ...args: string[]): string | undefined => {
  const result = spawnSync("git", ["-C", dir, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      PATH: process.env.PATH,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_NO_LAZY_FETCH: "1",
    },
  });
  return result.status === 0 ? result.stdout.replace(/\n$/, "") : undefined;
};

export const workTree = (cwd: string): string | undefined => git(cwd, "rev-parse", "--show-toplevel");

const started = (root: string, id: string): number => {
  const brief = readFileSync(path.join(root, "docs/handoffs", `${id}.md`), "utf8");
  const lines = brief.split(/\r?\n/).filter((line) => line.startsWith("Started:"));
  if (lines.length !== 1) return NaN;
  const match = /^Started: (\d{4}-\d{2}-\d{2}T\d{2}:\d{2})Z$/.exec(String(lines[0]));
  if (!match) return NaN;
  // Round-trip through UTC to reject dates that Date silently moves into the next month.
  const iso = `${match[1]}:00.000Z`;
  const date = new Date(iso);
  return date.toJSON() === iso ? date.getTime() : NaN;
};

/** The first addition on the first-parent chain is the last line, even after a removal and re-addition. */
const elapsed = (root: string, id: string): string => {
  let start: number;
  try {
    start = started(root, id);
  } catch {
    return "unknown";
  }
  if (!Number.isFinite(start)) return "unknown";
  const log = git(root, "log", "--first-parent", "--diff-filter=A", "--no-renames", "--format=%cI", "HEAD", "--", `records/${id}.json`);
  if (!log) return "unknown";
  const end = Date.parse(log.slice(log.lastIndexOf("\n") + 1));
  const minutes = Math.floor((end - start) / 60_000);
  if (!(minutes >= 0)) return "unknown";
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
};

export const leadTimes = (root: string): ((id: string) => string) => {
  const complete = git(root, "rev-parse", "--is-shallow-repository") === "false";
  return (id) => complete ? elapsed(root, id) : "unknown";
};
