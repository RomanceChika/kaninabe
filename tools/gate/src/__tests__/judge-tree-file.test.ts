import { chmodSync, mkdirSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { LINE_BOTH, repos } from "../collect/__tests__/repo.ts";
import type { Repo } from "../collect/__tests__/repo.ts";
import { KINDS } from "../input.ts";
import { BRIEF_FILE, judged, pr, tables } from "./judge-repo.ts";

vi.mock("../ready.table.ts", async (load) => (await import("./not-asked.ts")).withMadeUp(await load<object>()));

const make = repos();
const DIR = "tools/gate/src/__tests__";
const FILE = `${DIR}/b.sh`;
const GOOD = `${DIR}/b.ts`;

/** The repository, whose commit with the brief (the basis commit of the PR) also holds what `change` does to the work tree. */
const changing = (repo: Repo, change: (dir: string) => void): Repo => ({
  ...repo,
  commit: (files, message, who) => {
    if (files?.[BRIEF_FILE] !== undefined) change(repo.dir);
    return repo.commit(files, message, who);
  },
});

/** The lines about the plan: a path that no plan can name is not in it. */
const UNIT_FORM = /^(?:unit-place |unit-ref |gate unit-form)/;

const add = (name: string) => (dir: string): void => {
  mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
  writeFileSync(path.join(dir, name), "a\n");
};
const move = (from: string, to: string) => (dir: string): void => renameSync(path.join(dir, from), path.join(dir, to));

/** The lines of `gate judge` that differ between the cases: the findings, the line of the freeze and the verdict. */
const judge = (inBase: readonly string[], change: (dir: string) => void): { out: string[]; code: number } => {
  const repo = make();
  tables(repo);
  if (inBase.length > 0) repo.commit(Object.fromEntries(inBase.map((name) => [name, "a\n"])));
  return judged(repo, ...pr(changing(repo, change), { adds: [GOOD] }));
};

describe("gate judge is red on a file of the v3 tree without one of its forms, however the diff changes it (ST-221)", () => {
  it.each([
    ["added", [], FILE, add(FILE)],
    ["added in a folder with other characters", [], `${DIR}/日 "本'/b.sh`, add(`${DIR}/日 "本'/b.sh`)],
    ["added with a form, in a folder with other characters", [], `${DIR}/日/b.ts`, add(`${DIR}/日/b.ts`)],
    ["added with other characters after the ending", [], `${DIR}/b.ts日`, add(`${DIR}/b.ts日`)],
    ["renamed from a file that has a form", [GOOD], FILE, move(GOOD, FILE)],
    ["renamed to a file that has a form", [FILE], FILE, move(FILE, GOOD)],
    ["deleted", [FILE], FILE, (dir: string) => { unlinkSync(path.join(dir, FILE)); }],
    ["changed in its mode only", [FILE], FILE, (dir: string) => { chmodSync(path.join(dir, FILE), 0o755); }],
  ])("%s", (_how, inBase, name, change) => {
    const a = judge(inBase, change);
    expect(a.out.filter((line) => !UNIT_FORM.test(line))).toEqual([
      LINE_BOTH, "gate review-record: green", "gate basis: green",
      `tree-file ${name}: ${name} has none of the forms that a file of the v3 tree may have (tools/gate/src/tree-files.ts)`, "gate freeze: 1 finding(s)",
      "gate pr-scope: green", "gate brief-scope: green",
      "gate carry: green", "gate judge: red",
    ]);
    expect(a.code).toBe(1);
  });

  it("added as a link to nothing", () => {
    const a = judge([], (dir) => {
      mkdirSync(path.join(dir, DIR), { recursive: true });
      symlinkSync("c", path.join(dir, FILE));
    });
    expect(a.out.filter((line) => line.startsWith("tree-file ")).map((line) => line.slice(0, line.indexOf(":")))).toEqual([`tree-file ${FILE}`]);
    expect(a.out).toContain("gate freeze: 1 finding(s)");
    expect(a.code).toBe(1);
  });

  it.each([
    ["to a file", "compiler/base/src/b.ts", "c.ts"],
    ["to a folder, by a name that has a form", "compiler/base/src/b.ts", "a"],
    ["in the tests of a tool", GOOD, "c.ts"],
    ["of the form of data", `${DIR}/b.json`, "c.json"],
  ])("a link %s is no file of the tree, though its name has a form", (_to, name, target) => {
    const a = judge([], (dir) => {
      mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      symlinkSync(target, path.join(dir, name));
    });
    expect(a.out.filter((line) => line.startsWith("config-link ")).map((line) => line.slice(0, line.indexOf(":")))).toEqual([`config-link ${name}`]);
    expect(a.out.at(-1)).toBe("gate judge: red");
    expect(a.code).toBe(1);
  });

  it("a link to a folder, by the name of a folder, has none of the forms and is refused as a link too", () => {
    const name = "compiler/base/src/b";
    const a = judge([], (dir) => {
      mkdirSync(path.join(dir, "compiler/base/src"), { recursive: true });
      symlinkSync("a", path.join(dir, name));
    });
    expect(a.out.filter((line) => /^(?:config-link|tree-file) /.test(line)).map((line) => line.slice(0, line.indexOf(":")))).toEqual([`config-link ${name}`, `tree-file ${name}`]);
    expect(a.code).toBe(1);
  });

  // `carry` is left out: this repository has no list of moves, so `gate collect` stops before the findings.
  it.each(KINDS.filter((kind) => kind !== "carry"))("a link is refused in a draft of the kind %s", (kind) => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(changing(repo, (dir) => {
      mkdirSync(path.join(dir, DIR), { recursive: true });
      symlinkSync("c.ts", path.join(dir, GOOD));
    }), { kind });
    const a = judged(repo, base, head, { req: { draft: true } });
    expect(a.out).toContain(`config-link ${GOOD}: remove the symbolic link or gitlink`);
    expect(a.out.at(-1)).not.toBe("gate judge: green");
    expect(a.code).not.toBe(0);
  });

  it("control: the same pull request with a file that has a form is green", () => {
    const a = judge([], add(GOOD));
    expect(a.out.at(-1)).toBe("gate judge: green");
    expect(a.code).toBe(0);
  });
});
