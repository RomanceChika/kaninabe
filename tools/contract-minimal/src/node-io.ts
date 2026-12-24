import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { GIT_OUTPUT_LIMIT, gitEnvironment, pathOf } from "../../gate/src/collect/sys.ts";
import type { Sys } from "./sys.ts";

const TSC_OUTPUT_LIMIT = 256 * 1024 * 1024;

/** One git call in `root` with an environment of its own; any failure to run or a status that is not 0 is an error. */
const git = (root: string, env: Readonly<Record<string, string>>, args: readonly string[]): Buffer => {
  const run = spawnSync("git", args, { cwd: root, env, maxBuffer: GIT_OUTPUT_LIMIT, stdio: ["ignore", "pipe", "pipe"] });
  if (run.status !== 0) throw new Error(`git ${String(args[0])} failed: ${String(run.stderr)}`);
  return run.stdout;
};

/** The real interface over the head checkout at `root`: git runs without a shell, in a neutral environment, and the base tree is made in a new temporary directory that is removed afterwards. */
export const realSys = (root: string): Sys => {
  const env = gitEnvironment(pathOf(process.env));
  return {
    architecture: (commit) => git(root, env, ["show", `${commit}:architecture.json`]).toString("utf8"),
    diff: (base, head) => {
      const checkedOut = git(root, env, ["rev-parse", "HEAD"]).toString("utf8").trim();
      if (checkedOut !== head) throw new Error(`head ${head} is not the checked-out commit ${checkedOut}`);
      return git(root, env, ["diff", "--no-renames", "--name-status", "-z", base, head, "--"]).toString("utf8");
    },
    build: (base, head, applied) => {
      const dir = mkdtempSync(path.join(tmpdir(), "contract-minimal-"));
      try {
        const tree = path.join(dir, "tree");
        const own = { ...env, GIT_INDEX_FILE: path.join(dir, "index") };
        git(root, own, ["read-tree", base]);
        git(root, own, ["checkout-index", "--all", `--prefix=${tree}/`]);
        for (const change of applied) {
          const target = path.join(tree, change.path);
          rmSync(target, { force: true });
          if (change.status === "D") continue;
          mkdirSync(path.dirname(target), { recursive: true });
          writeFileSync(target, git(root, env, ["cat-file", "blob", `${head}:${change.path}`]));
        }
        const packages = path.join(root, "node_modules");
        if (existsSync(packages)) symlinkSync(packages, path.join(tree, "node_modules"), "dir");
        const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
        const built = spawnSync(process.execPath, [tsc, "-b", "--pretty", "false"], { cwd: tree, encoding: "utf8", maxBuffer: TSC_OUTPUT_LIMIT });
        if (built.error !== undefined) throw built.error;
        return { status: built.status, output: `${built.stdout}${built.stderr}` };
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
};
