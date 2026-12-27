import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GIT_OUTPUT_LIMIT, gitEnvironment, pathOf } from "../../gate/src/collect/sys.ts";
import type { Io, Run } from "./main.ts";
import { strykerSettings } from "./settings.ts";

/** How long one run of Stryker may take: more than twice the longest that was measured (365 seconds). */
const RUN_SECONDS = 15 * 60;

/** The signals that stop this program: Ctrl-C, the end of a job, a closed terminal. */
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

const REPOSITORY = fileURLToPath(new URL("../../../", import.meta.url));

/** The program of Stryker, from the packages of this repository. */
const STRYKER = fileURLToPath(new URL("../../bin/stryker.js", import.meta.resolve("@stryker-mutator/core")));

const readIfThere = (file: string): string | undefined => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
};

/** Where and how long Stryker runs, and the program of node that starts it. */
interface Place {
  readonly root: string;
  readonly seconds: number;
  readonly node: string;
}

/** Starts Stryker with one settings file. Its log goes to standard error. It is the head of a process group of its own, and the whole group is killed at the end, because a change can leave a process of the tests in an endless loop. */
const runStryker = ({ root, seconds, node }: Place, settings: string): Promise<{ kind: "ended"; code: number | null } | { kind: "timeout" } | { kind: "not-started" }> =>
  new Promise((resolve) => {
    let isLate = false;
    const killGroup = (): void => {
      try {
        if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
      } catch {
        // the group has ended
      }
    };
    for (const signal of SIGNALS) process.on(signal, killGroup); // before the start: without a handler a signal ends this program alone
    const child = spawn(node, [STRYKER, "run", settings], { cwd: root, stdio: ["ignore", 2, 2], detached: true });
    const timer = setTimeout(() => {
      isLate = true;
      killGroup();
    }, seconds * 1000);
    const finish = (result: { kind: "ended"; code: number | null } | { kind: "not-started" }): void => {
      clearTimeout(timer);
      for (const signal of SIGNALS) process.off(signal, killGroup);
      killGroup();
      resolve(isLate ? { kind: "timeout" } : result);
    };
    child.on("error", () => {
      finish({ kind: "not-started" });
    });
    child.on("close", (code) => {
      finish({ kind: "ended", code });
    });
  });

/** One run in a new folder under `.build/`, which is removed at the end with the copy of the tree and the report in it. */
const run = async (place: Place, paths: readonly string[]): Promise<Run> => {
  const { root } = place;
  const parent = path.join(root, ".build/mutation");
  mkdirSync(parent, { recursive: true });
  const folder = mkdtempSync(path.join(parent, "run-"));
  try {
    const settings = path.join(folder, "settings.json");
    writeFileSync(settings, JSON.stringify(strykerSettings(paths, path.relative(root, folder))));
    const ended = await runStryker(place, settings);
    return ended.kind === "ended" ? { ...ended, report: readIfThere(path.join(folder, "report.json")) } : ended;
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  }
};

/** The real `Io` over a repository: git without the settings of the machine, files, Stryker, the clock, standard output. */
export const nodeIo = (root: string = REPOSITORY, seconds: number = RUN_SECONDS, node: string = process.execPath): Io & Place => ({
  root,
  seconds,
  node,
  git: (args) => {
    const child = spawnSync("git", ["--literal-pathspecs", ...args], { cwd: root, env: gitEnvironment(pathOf(process.env)), encoding: "utf8", maxBuffer: GIT_OUTPUT_LIMIT, stdio: ["ignore", "pipe", "ignore"] });
    return child.status === 0 ? child.stdout : undefined;
  },
  run: (paths) => run({ root, seconds, node }, paths),
  now: () => Date.now(),
  out: (text) => {
    process.stdout.write(text);
  },
});
