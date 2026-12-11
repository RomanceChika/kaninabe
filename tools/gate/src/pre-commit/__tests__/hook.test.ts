import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { repos } from "../../collect/__tests__/repo.ts";
import { realHook } from "../hook.ts";

const make = repos();
const env = (extra: Record<string, string> = {}): Record<string, string | undefined> => ({ PATH: process.env.PATH, HOME: "/nonexistent", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", ...extra });
const text = (outcome: ReturnType<ReturnType<typeof realHook>["git"]>): string => (outcome.kind === "done" ? outcome.stdout.toString("utf8") : outcome.kind);
const print = (code: string): string[] => [process.execPath, "-e", code];

describe("the real form of the interface of the hook (ST-40, 4.4)", () => {
  it("git reads the index that GIT_INDEX_FILE names, and prints what the call prints", () => {
    const repo = make();
    repo.commit({ "a.txt": "a\n" }, "base");
    const other = path.join(repo.root, "other-index");
    copyFileSync(path.join(repo.gitDir, "index"), other);
    writeFileSync(path.join(repo.dir, "b.txt"), "b\n");
    repo.git("add", "b.txt");
    const real = realHook(repo.dir, env());
    expect(text(real.git(["diff", "--cached", "--name-only"]))).toBe("b.txt\n");
    const named = realHook(repo.dir, env({ GIT_INDEX_FILE: other }));
    expect(text(named.git(["diff", "--cached", "--name-only"]))).toBe("");
  });
  it("git ends with its status, and a program that is not there is not started", () => {
    const repo = make();
    expect(realHook(repo.dir, env()).git(["rev-parse", "--verify", "HEAD"])).toMatchObject({ kind: "done", status: 128 });
    expect(realHook(repo.dir, { PATH: "/nonexistent" }).git(["status"])).toEqual({ kind: "not-started" });
  });
  it("start writes the log, appends with `append`, and makes the folder", () => {
    const repo = make();
    const hook = realHook(repo.dir, env());
    expect(hook.start(print('console.log("one")'), ".build/logs/pre-commit/x.log", false)).toEqual({ kind: "done", status: 0 });
    expect(hook.start(print('console.error("two");process.exit(3)'), ".build/logs/pre-commit/x.log", true)).toEqual({ kind: "done", status: 3 });
    expect(readFileSync(path.join(repo.dir, ".build/logs/pre-commit/x.log"), "utf8")).toBe("one\ntwo\n");
    hook.start(print('console.log("three")'), ".build/logs/pre-commit/x.log", false);
    expect(readFileSync(path.join(repo.dir, ".build/logs/pre-commit/x.log"), "utf8")).toBe("three\n");
  });
  it("start hands the row no variable that starts with GIT_, CI=true and the other variables; the root is the working directory", () => {
    const repo = make();
    const hook = realHook(repo.dir, env({ GIT_INDEX_FILE: "/x/index", GIT_DIR: "/x/dir", KEEP_ME: "yes", CI: "false" }));
    hook.start(print("console.log(JSON.stringify([Object.keys(process.env).filter((k) => k.startsWith('GIT_')), process.env.CI, process.env.KEEP_ME, process.cwd()]))"), "l.log", false);
    expect(JSON.parse(readFileSync(path.join(repo.dir, "l.log"), "utf8"))).toEqual([[], "true", "yes", repo.dir]);
  });
  it("a program that does not exist is `not-started`, and the log is still closed", () => {
    const repo = make();
    expect(realHook(repo.dir, env()).start(["/nonexistent/program"], "l.log", false)).toEqual({ kind: "not-started" });
    expect(existsSync(path.join(repo.dir, "l.log"))).toBe(true);
  });
});
