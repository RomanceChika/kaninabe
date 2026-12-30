import { readFileSync, writeFileSync } from "node:fs";
import { gitReader } from "../git-read/reader.ts";
import { present } from "./present.ts";
import { make, plan, type Repo } from "./st98-fixture.ts";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { LINE_BOTH, LINE_NO_RECORD, RECORD, REPOSITORY, recordFile } from "../collect/__tests__/repo.ts";
import type { Files } from "../collect/__tests__/repo.ts";
import { main } from "../main.ts";
import { globMatches } from "../glob.ts";
import { BRIEF_ROUNDS, PAPERS } from "../local-pass/__tests__/support.ts";
import { judged as judgeRepo, tables } from "./judge-repo.ts";
import { FINDING, STANDARD_BINDINGS, answerLink, fake, fullA, green, plain, rd } from "./support.ts";

vi.mock("../ready.table.ts", async (load) => (await import("./not-asked.ts")).withMadeUp(await load<object>()));

vi.mock("../git-read/reader.ts", () => ({ gitReader: vi.fn() }));
const LIST = "tools/gate/ai-tool-config.tsv";
const realList = readFileSync(new URL("../../ai-tool-config.tsv", import.meta.url));
const A = "AGENTS.md";
const B = "nested/CLAUDE.md";
const text = "instructions\n";
const both = { [A]: text, [B]: text };
const record = (rounds: object[]) => recordFile({ kind: "docs", unit: "ST-99", rounds: [...BRIEF_ROUNDS, ...rounds] });
const full = (commit: string, a?: readonly string[], b?: readonly string[]) => [
  { ...fullA(commit), config: a },
  rd("full", "reviewer-b", { commit, answer: answerLink(10, "pull", REPOSITORY, 7), config: b }),
];

const judged = (repo: Repo, base: string, head: string) => {
  tables(repo, { [LIST]: null });
  const list = present(repo.trees.get(base)).get(LIST);
  if (list) writeFileSync(path.join(repo.dir, LIST), present(repo.blobs.get(list.object)));
  const { reader } = plan(repo, base, head);
  const range = vi.spyOn(reader, "firstParentRange");
  vi.mocked(gitReader).mockReturnValueOnce(reader);
  const result = judgeRepo(repo, base, head);
  expect(range).toHaveBeenCalledWith(base, head, repo.chain.length - 1);
  return result;
};

interface Change {
  before?: Files;
  baseLink?: string;
  list?: string | Buffer | null;
  change?: (repo: Repo, first: string) => string;
  rounds?: (point: string, first: string) => object[];
}

// The final commit stages just the record, preserving even index-only entries of the reviewed tree.
const review = (files: Files, options: Change = {}) => {
  const repo = make();
  const links = options.baseLink ? { [options.baseLink]: repo.file("elsewhere", "120000") } : {};
  const base = repo.commit({ [LIST]: options.list === undefined ? realList : options.list, ...options.before }, "base", {}, links);
  const first = repo.commit({ [RECORD]: record([]), ...PAPERS, ...files });
  const point = options.change?.(repo, first) ?? first;
  const head = repo.commit({ [RECORD]: record(options.rounds?.(point, first) ?? full(point)) }, "review");
  return judged(repo, base, head);
};

type Result = ReturnType<typeof review>;
const listed = (result: Result, ...paths: string[]) => {
  const prefix = "ai-tool-config: ";
  expect(result.out.filter((line) => line.startsWith(prefix)).map((line) => line.slice(prefix.length)).sort()).toEqual(paths.sort());
};
const clear = (result: Result, ...paths: string[]) => {
  expect(result.out).toContain("gate review-record: green");
  listed(result, ...paths);
};
const mismatch = (result: Result, ...roles: string[]) => {
  expect(result.code).toBe(1);
  expect(result.out).toContain(LINE_BOTH);
  expect(result.out).toContain("gate review-record: " + roles.length + " finding(s)");
  for (const role of roles) expect(result.out.some((line) => line.startsWith("config-round reviewer-" + role + ": "))).toBe(true);
};

describe("ST-63 review-record through gate judge", () => {
  it("the real list is accepted and its globs cover the entry files, settings and list", () => {
    clear(review({ "notes.md": text }));
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(realList);
    expect(source.endsWith("\n")).toBe(true);
    const globs = source.slice(0, -1).split("\n").map((line) => present(line.split("\t")[0]));
    for (const name of [A, "CLAUDE.md", B, ".claude/settings.json", ".agents/skills/a.md", LIST]) {
      expect(globs.some((glob) => globMatches(glob, name)), name).toBe(true);
    }
  });

  it("(a) no match and neither round has config", () => {
    clear(review({ "notes.md": text, "agents.md": text }));
  });

  it("(a) a valid UTF-8 replacement character in a reason is text", () => {
    clear(review({ "notes.md": text }, { list: "a_1-b.*\t説明 \uFFFD\n" }));
  });

  it("(b) both reviewers name exactly the matches in different orders", () => {
    clear(review({ ...both, "notes.md": text }, { rounds: (p) => full(p, [B, A], [A, B]) }), A, B);
  });

  it("(b) a later full round naming a commit outside the chain is history", () => {
    clear(review(both, { rounds: (p) => [...full(p, [A, B], [B, A]), fullA("0".repeat(40))] }), A, B);
  });

  it.each(["a", "b"])("(c) only reviewer-%s omits config", (role) => {
    mismatch(review(both, { rounds: (p) => role === "a" ? full(p, undefined, [A, B]) : full(p, [A, B]) }), role);
  });

  it.each([
    ["extra", [A, B, "notes.md"]],
    ["missing", [A]],
    ["substitution", [A, "notes.md"]],
  ] as const)("(d) rejects reviewer-b's %s path", (_name, config) => {
    mismatch(review({ ...both, "notes.md": text }, { rounds: (p) => full(p, [B, A], config) }), "b");
  });

  it("(e) no match forbids config", () => {
    mismatch(review({ "notes.md": text }, { rounds: (p) => full(p, [A]) }), "a");
  });

  it("(f) only an older full round of reviewer-a has the right config", () => {
    mismatch(review(both, {
      change: (repo) => repo.commit({ "notes.md": text }),
      rounds: (p, first) => [{ ...fullA(first), config: [A, B] }, ...full(p, undefined, [A, B])],
    }), "a");
  });

  it.each([
    ["notes.md", [A]],
    [B, [A, B]],
  ] as const)("(g) rename to %s needs exactly the listed sides", (to, paths) => {
    const files = { [A]: null, [to]: text };
    const before = { [A]: text };
    clear(review(files, { before, rounds: (p) => full(p, paths, paths) }), ...paths);
    mismatch(review(files, { before, rounds: (p) => full(p, [to], [A]) }), ...(to === B ? ["a", "b"] : ["a"]));
  });

  it("(h) reverting a listed change leaves no match in the net diff", () => {
    clear(review({ [A]: "changed" }, { before: { [A]: text }, change: (repo) => repo.commit({ [A]: text }) }));
  });

  it("(i) deletion needs config", () => {
    const result = review({ [A]: null }, { before: { [A]: text } });
    mismatch(result, "a", "b");
    listed(result, A);
  });

  it("(i) a link replaced by a regular file of the same bytes needs config and has no head link", () => {
    const result = review({ [A]: "elsewhere" }, { baseLink: A });
    mismatch(result, "a", "b");
    listed(result, A);
  });

  it("(i) a mode change alone needs config", () => {
    const result = review({}, {
      before: { [A]: text },
      change: (repo, first) => repo.commit({}, "mode", {}, { [A]: { ...repo.entry(first, A), mode: "100755" } }),
    });
    mismatch(result, "a", "b");
    listed(result, A);
  });

  it("(j) removing a base glob cannot hide a newly added path from either reviewer", () => {
    const headList = LIST + "\tthis list\n";
    const name = "new.tool";
    const result = review({ [LIST]: headList, [name]: text }, {
      list: headList + name + "\ttool settings\n",
      rounds: (p) => full(p, [LIST], [LIST]),
    });
    mismatch(result, "a", "b");
    listed(result, LIST, name);
    expect(result.out.filter((line) => line.startsWith("config-round ") && line.includes(name))).toHaveLength(2);
  });

  it("(j) a glob added in the head makes no new path eligible for either reviewer's config", () => {
    const baseList = LIST + "\tthis list\n";
    const name = "new.tool";
    const headList = baseList + name + "\ttool settings\n";
    const result = review({ [LIST]: headList, [name]: text }, {
      list: baseList,
      rounds: (p) => full(p, [LIST, name], [LIST, name]),
    });
    mismatch(result, "a", "b");
    listed(result, LIST);
    expect(result.out.filter((line) => line.startsWith("config-round ") && line.includes(name))).toHaveLength(2);
  });

  it.each([
    ["missing", null],
    ["empty", ""],
    ["no tab", "file reason\n"],
    ["extra tab", "file\treason\tother\n"],
    ["no final LF", "file\treason"],
    ["blank line", "file\treason\n\n"],
    ["empty glob", "\treason\n"],
    ["empty reason", "file\t\n"],
    ["illegal character", "fi?le\treason\n"],
    ["leading slash", "/file\treason\n"],
    ["trailing slash", "file/\treason\n"],
    ["empty segment", "a//b\treason\n"],
    ["dot segment", "a/./b\treason\n"],
    ["parent segment", "a/../b\treason\n"],
    ["duplicate glob", "a\tone\nb\ttwo\na\tthree\n"],
    ["NUL", "file\trea\0son\n"],
    ["CR", "file\treason\r\n"],
    ["non-UTF-8 byte in the reason", Buffer.from([0x61, 9, 0xff, 10])],
  ] as const)("(k) stops without a verdict for a bad base list (%s)", (_name, list) => {
    const result = review({ "notes.md": text }, { list });
    expect(result.code).toBe(2);
    expect(result.out).toContainEqual(expect.stringMatching(/^gate review-record: could not run \(.*ai-tool-config\.tsv/));
    expect(result.out.at(-1)).toBe("gate judge: could not run");
  });

  it("(m) findings on the point and a clear round off the point earn only full-round", () => {
    const result = review(both, {
      change: (repo) => repo.commit({ "notes.md": text }),
      rounds: (p, first) => [fullA(p, FINDING), present(full(first)[1])],
    });
    expect(result.out).toContain("gate review-record: 2 finding(s)");
    expect(result.out).toContainEqual(expect.stringMatching(/^full-round reviewer-a: /));
    expect(result.out).toContainEqual(expect.stringMatching(/^full-round reviewer-b: /));
  });

  it.each(["missing", "malformed"])("(n) names the match alongside the %s record finding without scope", (state) => {
    const repo = make();
    const base = repo.commit({ [LIST]: realList });
    const head = repo.commit({ [A]: text, ...(state === "missing" ? {} : { [RECORD]: "{" }) });
    const result = judged(repo, base, head);
    expect(result.code).toBe(1);
    expect(result.out).toContain(LINE_NO_RECORD);
    if (state === "missing") expect(result.out).toContainEqual(expect.stringMatching(/^record-count \(pr\): /));
    expect(result.out).toContainEqual(expect.stringMatching(state === "missing" ? /^record-malformed \(pr\): / : /^record-malformed \(record\): /));
    listed(result, A);
  });

  it("(n) review-record stops if the facts omit the net diff", () => {
    const input = plain(green(), { over: { netDiff: undefined } });
    const { io, out } = fake({ "facts.json": JSON.stringify(input), "bindings.yaml": STANDARD_BINDINGS, [LIST]: realList.toString("utf8") });
    expect(main(["review-record", "facts.json"], io)).toBe(2);
    expect(out).toEqual([expect.stringMatching(/^gate: could not run .*facts.*schema/)]);
  });

  describe.each(["120000", "160000"])("(o) forbidden head mode %s", (mode) => {
    it.each([
      [A, true], [A, false], ["unlisted", false], ["unlisted", true],
    ] as const)("rejects %s with config present = %s", (name, acknowledged) => {
      const config = acknowledged ? [name] : undefined;
      const result = review({}, {
        change: (repo, first) => {
          const object = mode === "120000" ? repo.entry(first, RECORD).object : first;
          return repo.commit({}, "link", {}, { [name]: { object, mode, type: mode === "120000" ? "blob" : "commit" } });
        },
        rounds: (p) => full(p, config, config),
      });
      expect(result.code).toBe(1);
      expect(result.out).toContain(LINE_BOTH);
      expect(result.out.some((line) => line.startsWith("config-link " + name + ": "))).toBe(true);
      expect(result.out).toContain("gate review-record: " + ((name === A) === acknowledged ? 1 : 3) + " finding(s)");
    });
  });

  it("(q) a regular file at the prefix of a trailing /** is listed", () => {
    const result = review({ ".vscode": text });
    mismatch(result, "a", "b");
    listed(result, ".vscode");
  });
});
