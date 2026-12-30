import { chmodSync, mkdirSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { LINE_BOTH, repos } from "../collect/__tests__/repo.ts";
import type { Repo } from "../collect/__tests__/repo.ts";
import { BRIEF_FILE, judged, pr, tables } from "./judge-repo.ts";

vi.mock("../ready.table.ts", async (load) => (await import("./not-asked.ts")).withMadeUp(await load<object>()));

const make = repos();
const DIR = "tools/gate/src/__tests__";
const FILE = `${DIR}/binding.gyp`;

/** The repository, whose commit with the brief (the basis commit of the PR) also holds what `change` does to the work tree. */
const changing = (repo: Repo, change: (dir: string) => void): Repo => ({
  ...repo,
  commit: (files, message, who) => {
    if (files?.[BRIEF_FILE] !== undefined) change(repo.dir);
    return repo.commit(files, message, who);
  },
});

/** The lines about the plan: a path that no plan can name is not in it. */
const UNIT_FORM = /^(?:unit-place |gate unit-form)/;

const add = (name: string) => (dir: string): void => {
  mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
  writeFileSync(path.join(dir, name), "a\n");
};

describe("gate judge is red on a file that npm reads by itself, however the diff changes it (ST-219)", () => {
  it.each([
    ["added", false, FILE, add(FILE)],
    ["added in a folder with other characters", false, `${DIR}/日 \"本'/binding.gyp`, add(`${DIR}/日 \"本'/binding.gyp`)],
    ["added in the folder of npm", false, `${DIR}/node_modules/a.js`, add(`${DIR}/node_modules/a.js`)],
    ["renamed to another name", true, FILE, (dir: string) => { renameSync(path.join(dir, FILE), path.join(dir, DIR, "b.tsv")); }],
    ["deleted", true, FILE, (dir: string) => { unlinkSync(path.join(dir, FILE)); }],
    ["changed in its mode only", true, FILE, (dir: string) => { chmodSync(path.join(dir, FILE), 0o755); }],
  ])("%s", (_how, inBase, name, change) => {
    const repo = make();
    tables(repo);
    if (inBase) repo.commit({ [FILE]: "a\n" });
    const a = judged(repo, ...pr(changing(repo, change)));
    expect(a.out.filter((line) => !UNIT_FORM.test(line))).toEqual([
      LINE_BOTH, "gate review-record: green", "gate basis: green",
      `npm-file ${name}: ${name} is a file that npm reads by itself; no PR may change one`, "gate freeze: 1 finding(s)",
      "gate pr-scope: green", "gate brief-scope: green", "gate carry: green", "gate judge: red",
    ]);
    expect(a.code).toBe(1);
  });

  it.each([
    ["added as a link to nothing", false],
    ["turned into a link", true],
  ])("%s", (_how, inBase) => {
    const repo = make();
    tables(repo);
    if (inBase) repo.commit({ [FILE]: "a\n" });
    const a = judged(repo, ...pr(changing(repo, (dir) => {
      if (inBase) unlinkSync(path.join(dir, FILE));
      else mkdirSync(path.join(dir, DIR), { recursive: true });
      symlinkSync("b", path.join(dir, FILE));
    })));
    expect(a.out).toContain(`npm-file ${FILE}: ${FILE} is a file that npm reads by itself; no PR may change one`);
    expect(a.out).toContain("gate freeze: 1 finding(s)");
    expect(a.code).toBe(1);
  });

  it("control: the same pull request without such a file is green", () => {
    const repo = make();
    tables(repo);
    const a = judged(repo, ...pr(changing(repo, add(`${DIR}/binding.gyp.tsv`)), { adds: [`${DIR}/binding.gyp.tsv`] }));
    expect(a.out.at(-1)).toBe("gate judge: green");
    expect(a.code).toBe(0);
  });
});
