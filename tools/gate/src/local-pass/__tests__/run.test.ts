import { gitReader } from "../../git-read/reader.ts";
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { realLocal } from "../local.ts";
import { LOCAL_REASONS } from "../reasons.ts";
import { run } from "../run.ts";
import type { Local } from "../local.ts";
import type { Row } from "../rows.ts";
import { gitIn } from "../../collect/__tests__/repo.ts";
import { REASONS } from "../../collect/reasons.ts";
import { BASE_FILES, MARKER, OK, capture, expectedKey, localOf, placeOf, reasonLine, repos, row } from "./support.ts";
import type { Repo } from "./support.ts";

const make = repos();
const LOG = ".build/logs/local-pass";
const logOf = (repo: Repo, id: string): string => readFileSync(path.join(repo.dir, LOG, `${id}.log`), "utf8");

/** `run` over a repository, the real interface unless a fake is given. */
const go = (repo: Repo, base: string, rows: readonly Row[] = OK, local: Local = localOf(repo)): { code: number; out: string[] } => {
  const c = capture();
  return { code: run(base, rows, local, c.io, gitReader(local)), out: c.out };
};
/** A repository with a base and one commit of a PR. */
const small = (files: Record<string, string> = {}): { repo: Repo; base: string; head: string } => {
  const repo = make();
  const base = repo.commit(BASE_FILES, "base");
  return { repo, base, head: repo.commit({ "src/a.ts": "export const a = 1;\n", ...files }, "pr") };
};
const recordIn = (repo: Repo): string[] => (existsSync(placeOf(repo)) ? readdirSync(placeOf(repo)) : []);
/** A row that appends a line to a file of the ignored folder, so that the later rows can be seen to have run. */
const mark = (id: string, exit = 0): Row => row(id, `require("node:fs").mkdirSync(".build/marks",{recursive:true});require("node:fs").writeFileSync(".build/marks/${id}","x");process.exit(${exit})`);

describe("gate local-pass run: all green (ST-26, 4.4 steps 7 and 9)", () => {
  it("writes the record of 4.5 and prints one line per row and the last line", () => {
    const { repo, base, head } = small();
    const rows = [row("one"), row("two"), row("three")];
    const r = go(repo, base, rows);
    expect(r.out).toEqual(["one: green", "two: green", "three: green", "gate local-pass run: green"]);
    expect(r.code).toBe(0);
    const key = expectedKey(repo, head);
    expect(readdirSync(placeOf(repo))).toEqual([`${key}.json`]);
    const text = readFileSync(path.join(placeOf(repo), `${key}.json`), "utf8");
    expect(text).toBe(`${JSON.stringify({ localPass: 1, key, mergeBase: base, checks: ["one", "two", "three"] }, null, 2)}\n`);
  });

  it("in a linked work tree the record is in the git directory of that work tree, not in the work tree", () => {
    const { repo, base, head } = small();
    const linked = path.join(repo.root, "linked");
    repo.git("worktree", "add", "-q", "--detach", linked, head);
    const printed = gitIn(linked, ["rev-parse", "--git-path", "kaninabe/local-pass"]);
    expect(path.isAbsolute(printed)).toBe(true);
    expect(printed).toContain(`${path.sep}worktrees${path.sep}`);
    const c = capture();
    expect(run(base, OK, localOf({ ...repo, dir: linked }), c.io)).toBe(0);
    expect(readdirSync(printed)).toEqual([`${expectedKey(repo, head)}.json`]);
    expect(existsSync(path.join(linked, ".git", "kaninabe"))).toBe(false);
  });

  it("the rows get the root as working directory and CI=true, and both streams go to the log of the row", () => {
    const { repo, base } = small();
    const local = realLocal(repo.dir, { ...process.env, CI: "no", ST26_PASSED: "yes" });
    const r = go(repo, base, [row("env", `console.log(process.cwd()+" "+process.env.CI+" "+process.env.ST26_PASSED);console.error("err")`)], local);
    expect(r.code).toBe(0);
    expect(logOf(repo, "env")).toBe(`${repo.dir} true yes\nerr\n`);
  });

  it("the rows get /dev/null as standard input", () => {
    const { repo, base } = small();
    expect(go(repo, base, [row("in", `const fs=require("node:fs");const a=fs.fstatSync(0);const b=fs.statSync("/dev/null");console.log(a.rdev===b.rdev&&a.isCharacterDevice())`)]).code).toBe(0);
    expect(logOf(repo, "in")).toBe("true\n");
  });

  it("a log is made anew for each run", () => {
    const { repo, base } = small();
    go(repo, base, [row("one", `console.log("first")`)]);
    // the second run needs a clean tree: the first run's logs are hidden by the committed rule
    go(repo, base, [row("one", `console.log("second")`)]);
    expect(logOf(repo, "one")).toBe("second\n");
  });
});

describe("gate local-pass run: a red row (4.2, 4.4 steps 5, 7 and 9)", () => {
  it("one red row: exit 1, no record, the later rows still ran, the log holds both streams", () => {
    const { repo, base } = small();
    const rows = [mark("first"), row("bad", `console.log("out");console.error("err");process.exit(3)`), mark("last")];
    const r = go(repo, base, rows);
    expect(r.out).toEqual(["first: green", `bad: red, log ${LOG}/bad.log`, "last: green", "gate local-pass run: red"]);
    expect(r.code).toBe(1);
    expect(recordIn(repo)).toEqual([]);
    expect(logOf(repo, "bad")).toBe("out\nerr\n");
    expect(readdirSync(path.join(repo.dir, ".build/marks")).sort()).toEqual(["first", "last"]);
  });

  it("a row that cannot be started and one ended by a signal are red", () => {
    const { repo, base } = small();
    const rows: Row[] = [{ id: "gone", argv: ["/nonexistent/program"] }, row("killed", `process.kill(process.pid,"SIGKILL")`)];
    const r = go(repo, base, rows);
    expect(r.out).toEqual([`gone: red, log ${LOG}/gone.log`, `killed: red, log ${LOG}/killed.log`, "gate local-pass run: red"]);
    expect(r.code).toBe(1);
    expect(existsSync(path.join(repo.dir, LOG, "gone.log"))).toBe(true);
  });

  it("a green record of the same key is gone after a red run", () => {
    const { repo, base } = small();
    expect(go(repo, base).code).toBe(0);
    expect(recordIn(repo)).toHaveLength(1);
    expect(go(repo, base, [row("bad", "process.exit(1)")]).code).toBe(1);
    expect(recordIn(repo)).toEqual([]);
  });
});

describe("gate local-pass run: a row that changes the work tree (step 8)", () => {
  const stops = (code: string, expectGone = true): void => {
    const { repo, base } = small();
    expect(go(repo, base).code).toBe(0);
    const r = go(repo, base, [row("edit", code)]);
    expect(r.out.at(-1)).toBe(reasonLine(LOCAL_REASONS.changed));
    expect(r.code).toBe(2);
    expect(recordIn(repo).length === 0).toBe(expectGone);
  };
  it("edits a tracked file", () => stops(`require("node:fs").appendFileSync("base.txt","x")`));
  it("adds an untracked file", () => stops(`require("node:fs").writeFileSync("new.txt","x")`));
  it("makes a commit", () =>
    stops(`const r=require("node:child_process").spawnSync("git",["-c","user.name=a","-c","user.email=a@example.com","-c","commit.gpgsign=false","-c","core.hooksPath=/dev/null","commit","-q","--allow-empty","-m","m"],{env:{PATH:process.env.PATH,GIT_CONFIG_GLOBAL:"/dev/null",GIT_CONFIG_NOSYSTEM:"1"}});process.exit(r.status??1)`));

  it("a root .gitignore without .build/ shows exactly this stop: the logs themselves change the tree", () => {
    const repo = make();
    const base = repo.commit({ "base.txt": "b\n" }, "base");
    repo.commit({ "src/a.ts": "x\n" }, "pr");
    const r = go(repo, base);
    expect(r.out.at(-1)).toBe(reasonLine(LOCAL_REASONS.changed));
    expect(r.code).toBe(2);
  });
});

describe("gate local-pass run: the row frozen takes the paths of the PR (4.2)", () => {
  const frozen = (code = `console.log(process.argv.length-1)`): Row => row("frozen", code);
  const many = (n: number): Record<string, string> => Object.fromEntries(Array.from({ length: n }, (_, i) => [`p/${i}.txt`, `${i}\n`]));
  const pr = (files: Record<string, string>): { repo: Repo; base: string } => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    repo.commit(files, "pr");
    return { repo, base };
  };

  it("with no path: no call, the log exists and is empty, green", () => {
    const { repo, base } = pr({});
    const r = go(repo, base, [frozen()]);
    expect(r.out).toEqual(["frozen: green", "gate local-pass run: green"]);
    expect(logOf(repo, "frozen")).toBe("");
  });
  it("with 1,000 paths: one call", () => {
    const { repo, base } = pr(many(1000));
    expect(go(repo, base, [frozen()]).code).toBe(0);
    expect(logOf(repo, "frozen")).toBe("1000\n");
  });
  it("with 1,001 paths: two calls, the second appending to the log", () => {
    const { repo, base } = pr(many(1001));
    expect(go(repo, base, [frozen()]).code).toBe(0);
    expect(logOf(repo, "frozen")).toBe("1000\n1\n");
  });
  it("a red second call makes the row red", () => {
    const { repo, base } = pr(many(1001));
    const r = go(repo, base, [frozen(`const n=process.argv.length-1;console.log(n);process.exit(n===1?1:0)`)]);
    expect(r.out).toEqual([`frozen: red, log ${LOG}/frozen.log`, "gate local-pass run: red"]);
    expect(logOf(repo, "frozen")).toBe("1000\n1\n");
  });
  it("the paths are those of the whole PR, in the order of the listing, not of the commits", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    repo.commit({ "b.txt": "1\n" }, "one");
    repo.commit({ "a.txt": "1\n", "b.txt": "2\n" }, "two");
    expect(go(repo, base, [frozen(`console.log(process.argv.slice(1).join(","))`)]).code).toBe(0);
    expect(logOf(repo, "frozen")).toBe("a.txt,b.txt\n");
  });
  it("only the row with the id frozen is completed", () => {
    const { repo, base } = pr({ "x.txt": "1\n" });
    go(repo, base, [row("other", `console.log(process.argv.length-1)`)]);
    expect(logOf(repo, "other")).toBe("0\n");
  });
});

describe("gate local-pass run: the stops before the rows (4.4 steps 1 to 6)", () => {
  it("a base that is not a commit", () => {
    const { repo } = small();
    const r = go(repo, "1".repeat(40));
    expect(r.out).toEqual([reasonLine(REASONS.notCommit)]);
    expect(r.code).toBe(2);
    expect(recordIn(repo)).toEqual([]);
  });
  it("a head equal to the base: the PR has no commit; an earlier record of that key stays", () => {
    const { repo, base, head } = small();
    expect(go(repo, base).code).toBe(0);
    const record = recordIn(repo);
    const r = go(repo, head);
    expect(r.out).toEqual([reasonLine("the pull request has no commit")]);
    expect(r.code).toBe(2);
    expect(recordIn(repo)).toEqual(record);
  });
  it("a tree with a submodule entry", () => {
    const { repo, base } = small();
    repo.git("update-index", "--add", "--cacheinfo", `160000,${"1".repeat(40)},sub`);
    repo.git("commit", "-q", "-m", "sub");
    const r = go(repo, base, [mark("never")]);
    expect(r.out).toEqual([reasonLine(LOCAL_REASONS.submodule)]);
    expect(r.code).toBe(2);
    expect(existsSync(path.join(repo.dir, ".build"))).toBe(false);
  });
  it("the root is not the top level of a work tree", () => {
    const { repo, base } = small();
    const r = go(repo, base, OK, localOf({ ...repo, dir: path.join(repo.dir, "src") }));
    expect(r.out).toEqual([reasonLine("the command does not run at the top level of a checkout")]);
    expect(r.code).toBe(2);
  });
  it("a checkout with no commit", () => {
    const repo = make();
    const r = go(repo, "1".repeat(40));
    expect(r.out).toEqual([reasonLine(LOCAL_REASONS.noHead)]);
    expect(r.code).toBe(2);
  });
  it("an unclean tree before the rows: no row started, and the green record of that key is gone", () => {
    const { repo, base } = small();
    expect(go(repo, base).code).toBe(0);
    writeFileSync(path.join(repo.dir, `${MARKER}.txt`), "x\n");
    const r = go(repo, base, [mark("never")]);
    expect(r.out).toEqual([reasonLine(LOCAL_REASONS.unclean)]);
    expect(r.code).toBe(2);
    expect(existsSync(path.join(repo.dir, ".build/marks"))).toBe(false);
    expect(recordIn(repo)).toEqual([]);
  });
});

describe("gate local-pass run: a log that cannot be written stops the run (4.2, 4.3)", () => {
  const STOP = reasonLine(LOCAL_REASONS.logWrite);
  const boom = (): never => { throw new Error(`denied ${MARKER}`); };
  const many = (n: number): Record<string, string> => Object.fromEntries(Array.from({ length: n }, (_, i) => [`p/${i}.txt`, `${i}\n`]));
  const frozen = row("frozen", `console.log(process.argv.length-1)`);
  const first = (): Row => row("first");
  const ends = (r: { code: number; out: string[] }, before: string[]): void => {
    expect(r.out).toEqual([...before, STOP]);
    expect(r.code).toBe(2);
  };

  it("fake: start throws for the log of a row after a green row: no line for it, no later row, no record", () => {
    const { repo, base } = small();
    const real = localOf(repo);
    const later = mark("later");
    const r = go(repo, base, [first(), row("bad"), later], { ...real, start: (argv, log, append) => (log.endsWith("bad.log") ? boom() : real.start(argv, log, append)) });
    ends(r, ["first: green"]);
    expect(existsSync(path.join(repo.dir, ".build/marks"))).toBe(false);
    expect(recordIn(repo)).toEqual([]);
    expect(r.out.join("\n")).not.toContain(MARKER);
  });
  it("fake: emptyLog throws for frozen with no path, after a green row", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    repo.commit({}, "pr");
    const real = localOf(repo);
    const r = go(repo, base, [first(), frozen, mark("later")], { ...real, emptyLog: boom });
    ends(r, ["first: green"]);
    expect(existsSync(path.join(repo.dir, ".build/marks"))).toBe(false);
    expect(recordIn(repo)).toEqual([]);
  });
  it("fake: start throws for the second call of frozen, one call was made, after a green row", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    repo.commit(many(1001), "pr");
    const real = localOf(repo);
    let calls = 0;
    const r = go(repo, base, [first(), frozen, mark("later")], { ...real, start: (argv, log, append) => (log.endsWith("frozen.log") && ++calls === 2 ? boom() : real.start(argv, log, append)) });
    ends(r, ["first: green"]);
    expect(existsSync(path.join(repo.dir, ".build/marks"))).toBe(false);
    expect(calls).toBe(2);
    expect(logOf(repo, "frozen")).toBe("1000\n");
    expect(recordIn(repo)).toEqual([]);
  });
  it("a file committed at the path .build makes the folder of the logs impossible, with the real Local", () => {
    const { repo, base } = small({ ".build": "a file\n" });
    ends(go(repo, base, [first()]), []);
    expect(recordIn(repo)).toEqual([]);
  });
});

describe("gate local-pass run: failures that need a fake (each name says which)", () => {
  it("fake: the old record cannot be removed (step 5 ii): the lock and the old record stay", () => {
    const { repo, base, head } = small();
    expect(go(repo, base).code).toBe(0);
    const real = localOf(repo);
    const r = go(repo, base, OK, { ...real, remove: (file) => (file.endsWith(".json") ? (() => { throw new Error("denied"); })() : real.remove(file)) });
    expect(r.out).toEqual([reasonLine(LOCAL_REASONS.gitDir)]);
    expect(r.code).toBe(2);
    expect(recordIn(repo).sort()).toEqual([`${expectedKey(repo, head)}.json`, "lock"]);
  });
  it("fake: the new record cannot be written", () => {
    const { repo, base } = small();
    const real = localOf(repo);
    const r = go(repo, base, OK, { ...real, replace: () => { throw new Error("disk full"); } });
    expect(r.out).toEqual(["one: green", reasonLine(LOCAL_REASONS.gitDir)]);
    expect(r.code).toBe(2);
    expect(recordIn(repo)).toEqual([]);
  });
  it("fake: git says the object of the head cannot be read (head with a status that is not accepted)", () => {
    const { repo, base } = small();
    const real = localOf(repo);
    const sys = { ...real.sys, git: (args: readonly string[]) => (args[0] === "rev-parse" && args.includes("HEAD^{commit}") ? ({ kind: "done", status: 1, stdout: Buffer.alloc(0) } as const) : real.sys.git(args)) };
    expect(go(repo, base, OK, { ...real, sys }).out).toEqual([reasonLine("git could not be read")]);
  });
  it("fake: the head is not 40 hex with a line feed", () => {
    const { repo, base } = small();
    const real = localOf(repo);
    const sys = { ...real.sys, git: (args: readonly string[]) => (args[0] === "rev-parse" && args.includes("HEAD^{commit}") ? ({ kind: "done", status: 0, stdout: Buffer.from("zz\n") } as const) : real.sys.git(args)) };
    expect(go(repo, base, OK, { ...real, sys }).out).toEqual([reasonLine(LOCAL_REASONS.noHead)]);
  });
  it("fake: git ends with status 128 for the head, as in a repository without a commit", () => {
    const { repo, base } = small();
    const real = localOf(repo);
    const sys = { ...real.sys, git: (args: readonly string[]) => (args[0] === "rev-parse" && args.includes("HEAD^{commit}") ? ({ kind: "done", status: 128, stdout: Buffer.alloc(0) } as const) : real.sys.git(args)) };
    expect(go(repo, base, OK, { ...real, sys }).out).toEqual([reasonLine(LOCAL_REASONS.noHead)]);
  });
  it("fake: the head moves while the rows run (the second reading of step 8 differs)", () => {
    const { repo, base } = small();
    const real = localOf(repo);
    let calls = 0;
    const sys = {
      ...real.sys,
      git: (args: readonly string[]) => {
        if (args[0] === "rev-parse" && args.includes("HEAD^{commit}") && ++calls === 2) return { kind: "done", status: 0, stdout: Buffer.from(`${"2".repeat(40)}\n`) } as const;
        return real.sys.git(args);
      },
    };
    expect(go(repo, base, OK, { ...real, sys }).out.at(-1)).toBe(reasonLine(LOCAL_REASONS.changed));
  });
});

describe("gate local-pass run: one run at a time in a work tree (ST-26a, 4.4 step 5)", () => {
  const LOCK = (repo: Repo): string => path.join(placeOf(repo), "lock");
  it("the lock is there before the run: stops with running, no row starts, the earlier record and the lock stay", () => {
    const { repo, base, head } = small();
    expect(go(repo, base).code).toBe(0);
    expect(localOf(repo).lock(LOCK(repo))).toBe(true);
    const r = go(repo, base, [mark("never")]);
    expect(r.out).toEqual([reasonLine(LOCAL_REASONS.running)]);
    expect(r.code).toBe(2);
    expect(existsSync(path.join(repo.dir, ".build/marks"))).toBe(false);
    expect(recordIn(repo).sort()).toEqual([`${expectedKey(repo, head)}.json`, "lock"]);
  });
  it("the lock is gone after a green run, after a red run, after a stop at step 6 and after a stop at step 8", () => {
    const { repo, base } = small();
    expect(go(repo, base).code).toBe(0);
    expect(existsSync(LOCK(repo))).toBe(false);
    expect(go(repo, base, [row("bad", "process.exit(1)")]).code).toBe(1);
    expect(existsSync(LOCK(repo))).toBe(false);
    writeFileSync(path.join(repo.dir, `${MARKER}.txt`), "x\n");
    expect(go(repo, base, OK).out).toEqual([reasonLine(LOCAL_REASONS.unclean)]);
    expect(existsSync(LOCK(repo))).toBe(false);
    rmSync(path.join(repo.dir, `${MARKER}.txt`));
    const r = go(repo, base, [row("edit", `require("node:fs").appendFileSync("base.txt","x")`)]);
    expect(r.out.at(-1)).toBe(reasonLine(LOCAL_REASONS.changed));
    expect(existsSync(LOCK(repo))).toBe(false);
  });
  it("a row starts a second run on the same root: it stops with running while the first run ends green with its record and without the lock", () => {
    const { repo, base, head } = small();
    const cli = fileURLToPath(new URL("../../cli.ts", import.meta.url));
    const second = `const r=require("node:child_process").spawnSync(process.execPath,[${JSON.stringify(cli)},"local-pass","run","${base}"],{encoding:"utf8"});require("node:fs").mkdirSync(".build",{recursive:true});require("node:fs").writeFileSync(".build/second.out",r.stdout+"|"+r.status)`;
    const r = go(repo, base, [row("outer", second)]);
    expect(r.out).toEqual(["outer: green", "gate local-pass run: green"]);
    expect(readFileSync(path.join(repo.dir, ".build/second.out"), "utf8")).toBe(`${reasonLine(LOCAL_REASONS.running)}\n|2`);
    expect(recordIn(repo)).toEqual([`${expectedKey(repo, head)}.json`]);
  });
  it("an output that throws for the line of a stop does not leave the lock (the lock is removed as the last act, also when guarded cannot print)", () => {
    const { repo, base } = small();
    writeFileSync(path.join(repo.dir, `${MARKER}.txt`), "x\n");
    const io = { read: () => undefined, out: () => { throw new Error("no output"); } };
    expect(() => run(base, OK, localOf(repo), io)).toThrow("no output");
    expect(existsSync(LOCK(repo))).toBe(false);
  });
  it("an output that throws for the last line of a green run does not leave the lock; the record is written before", () => {
    const { repo, base, head } = small();
    let thrown = false;
    const io = { read: () => undefined, out: (line: string) => { if (line.startsWith("gate local-pass run:")) { thrown = true; throw new Error("no output"); } } };
    run(base, OK, localOf(repo), io);
    expect(thrown).toBe(true);
    expect(recordIn(repo)).toEqual([`${expectedKey(repo, head)}.json`]);
  });
  it("fake: the lock cannot be created: stops with the reason of the git directory and removes nothing", () => {
    const { repo, base, head } = small();
    const real = localOf(repo);
    expect(go(repo, base).code).toBe(0);
    const r = go(repo, base, OK, { ...real, lock: () => { throw new Error("denied"); } });
    expect(r.out).toEqual([reasonLine(LOCAL_REASONS.gitDir)]);
    expect(r.code).toBe(2);
    expect(recordIn(repo)).toEqual([`${expectedKey(repo, head)}.json`]);
  });
  it("fake: the lock cannot be removed at the end of a green run: the output and the exit code are those of a green run", () => {
    const { repo, base } = small();
    const real = localOf(repo);
    const r = go(repo, base, OK, { ...real, remove: (file) => (file.endsWith("lock") ? (() => { throw new Error("denied"); })() : real.remove(file)) });
    expect(r.out).toEqual(["one: green", "gate local-pass run: green"]);
    expect(r.code).toBe(0);
    expect(existsSync(LOCK(repo))).toBe(true);
  });
});
