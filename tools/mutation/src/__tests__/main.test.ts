import { describe, expect, it } from "vitest";
import { main } from "../main.ts";
import type { Run } from "../main.ts";
import { BASE, FORK, HEAD, reportOf, TABLE, worldIo } from "./support.ts";
import type { Mutant, World } from "./support.ts";

const A = "packages/x/src/a.ts";
const B = "packages/x/src/b.ts";
const SOURCE = "const a = 1;\nconst b = 2;\nexport { a, b };\n";
const FILES = { [A]: SOURCE, [B]: SOURCE };
const ended = (mutants: Readonly<Record<string, readonly Mutant[]>>): Run => ({ kind: "ended", code: 0, report: reportOf(FILES, mutants) });
const KILLED: Mutant = { line: 1, status: "Killed" };
const SURVIVED: Mutant = { line: 2, status: "Survived" };

const start = async (world: World, argv: readonly string[] = [BASE]) => {
  const made = worldIo({ files: FILES, ...world });
  const code = await main(argv, made.io);
  return { code, first: made.first(), text: made.text(), started: made.started, asked: made.asked };
};

describe("a run that reached a verdict", () => {
  it("runs only the listed file, and writes what is left", async () => {
    const r = await start({ changes: [`M${A}`, "Mdocs/a.ts"], run: ended({ [A]: [KILLED, SURVIVED] }) });
    expect([r.code, r.started]).toEqual([0, [[A]]]);
    expect(r.text).toBe(
      [
        "変更 2 通り、残り 1 件、時間切れ 0 件、流れていない 0 件",
        `base \`${BASE}\`、head \`${HEAD}\`、30 秒`,
        "",
        "### 残った変更と、時間切れの変更",
        "",
        "| file | 行 | 変え方 | 変える前 | 変えた後 | 状態 | 件数 | 分類 |",
        "|---|---|---|---|---|---|---|---|",
        `| \`${A}\` | 2 | StringLiteral | \`c\` | \`""\` | Survived | 1 |  |`,
        "",
        "### 変更が 1 つも始まらない、差分の行(手の対照が要る)",
        "",
        `- \`${A}\`: 3`,
        "",
      ].join("\n"),
    );
  });

  it("says 0 only in the first line when nothing is left", async () => {
    const r = await start({ changes: [`M${A}`], run: ended({ [A]: [KILLED, { ...KILLED, line: 2 }, { ...KILLED, line: 3 }] }) });
    expect([r.code, r.text]).toEqual([0, `変更 3 通り、残り 0 件、時間切れ 0 件、流れていない 0 件\nbase \`${BASE}\`、head \`${HEAD}\`、30 秒\n`]);
  });

  it("names a file without a verdict next to one with a verdict, and does not count its changes", async () => {
    const r = await start({ changes: [`M${A}`, `A${B}`, "Mtools/gate/a.ts"], run: ended({ [A]: [KILLED], [B]: [{ line: 1, status: "Timeout" }] }) });
    expect([r.code, r.first]).toEqual([0, "変更 1 通り、残り 0 件、時間切れ 0 件、流れていない 2 件"]);
    expect(r.started).toEqual([[A, B]]);
    expect(r.text).toContain(["### 流れていない file(手の対照が要る)", "", "- `tools/gate/a.ts`: 流す木の外", `- \`${B}\`: 判定の出た変更が無い(Timeout 1)`, ""].join("\n"));
  });

  it("counts the changes that ran out of time apart, and lists them", async () => {
    const r = await start({ changes: [`M${A}`], run: ended({ [A]: [KILLED, { line: 2, status: "Timeout" }] }) });
    expect([r.code, r.first]).toEqual([0, "変更 2 通り、残り 0 件、時間切れ 1 件、流れていない 0 件"]);
    expect(r.text).toContain("| Timeout | 1 |  |");
  });

  it("counts the changes that are left before it puts them into rows", async () => {
    const r = await start({ changes: [`M${A}`], run: ended({ [A]: [SURVIVED, SURVIVED, { ...SURVIVED, replacement: "`x`" }] }) });
    expect(r.first).toBe("変更 3 通り、残り 3 件、時間切れ 0 件、流れていない 0 件");
    expect(r.text.match(/\| Survived \|/g)).toHaveLength(2);
  });
});

describe("nothing to run", () => {
  it.each([
    ["no listed path", ["Mdocs/a.ts"], "流した file は無い(流れていない 0 件)"],
    ["only a deleted file", [`D${A}`], "流した file は無い(流れていない 1 件)"],
    ["only a test file", ["Mpackages/x/src/__tests__/a.test.ts"], "流した file は無い(流れていない 1 件)"],
    ["only files of the gate", ["Mtools/gate/a.ts", "Mtools/gate/b.ts"], "流した file は無い(流れていない 2 件)"],
  ])("does not start Stryker for %s", async (_name, changes, first) => {
    const r = await start({ changes });
    expect([r.code, r.first, r.started]).toEqual([0, first, []]);
    expect(r.text.split("\n")[1]).toBe(`base \`${BASE}\`、head \`${HEAD}\``);
    for (const change of changes.filter((c) => !c.startsWith("Mdocs"))) expect(r.text).toContain(`- \`${change.slice(1)}\`: `);
  });
});

describe("a run that should have happened and did not", () => {
  it.each<[string, Run | string, string]>([
    ["the start throws", "no space left", "流れていない: no space left"],
    ["the first test fails", { kind: "ended", code: 1, report: undefined }, "流れていない: Stryker が exit 1 で終わった(理由は標準 error の log に在る)"],
    ["it fails after it wrote a report", { kind: "ended", code: 1, report: reportOf(FILES, { [A]: [KILLED] }) }, "流れていない: Stryker が exit 1 で終わった(理由は標準 error の log に在る)"],
    ["it is stopped by a signal", { kind: "ended", code: null, report: undefined }, "流れていない: Stryker が途中で止められた"],
    ["it does not start", { kind: "not-started" }, "流れていない: Stryker を起動できない"],
    ["it takes too long", { kind: "timeout" }, "流れていない: 道具の時間の上限を過ぎた"],
    ["there is no report", { kind: "ended", code: 0, report: undefined }, "流れていない: 報告の file が無い"],
    ["the report is cut short", { kind: "ended", code: 0, report: '{"files":{' }, "流れていない: 報告が読めない"],
    ["no change was made", ended({}), "流れていない: 判定の出た file が 1 つも無い"],
    ["no change has a verdict", ended({ [A]: [{ line: 1, status: "NoCoverage" }, { line: 2, status: "Timeout" }] }), "流れていない: 判定の出た file が 1 つも無い"],
  ])("exits with 2 when %s", async (_name, run, first) => {
    const r = await start({ changes: [`M${A}`, "Mtools/gate/a.ts"], run });
    expect([r.code, r.first]).toEqual([2, first]);
    expect(r.text.split("\n")[1]).toBe(`base \`${BASE}\`、head \`${HEAD}\`、30 秒`);
    expect(r.text).not.toContain("残り");
    expect(r.text).toContain(`- \`${A}\`: `);
    expect(r.text).toContain("- `tools/gate/a.ts`: 流す木の外");
  });
});

describe("a tree that changes while Stryker runs", () => {
  const run = ended({ [A]: [KILLED, { ...KILLED, line: 2 }, { ...KILLED, line: 3 }] });

  it.each<[string, NonNullable<World["after"]>]>([
    ["a file is edited", { status: ` M ${A}\0` }],
    ["a file is added", { others: "packages/x/src/__tests__/new.test.ts\0" }],
    ["git is told not to look at a file", { tracked: `h ${A}\0` }],
    ["another commit is checked out", { head: "c".repeat(40) }],
  ])("gives no list when %s", async (_name, after) => {
    const r = await start({ changes: [`M${A}`], run, after });
    expect([r.code, r.first]).toEqual([2, "流れていない: 流している間に木が変わった。もう一度流す"]);
    expect(r.text).toContain(`- \`${A}\`: `);
  });

  it("gives the list when nothing changed", async () => {
    expect((await start({ changes: [`M${A}`], run, after: {} })).code).toBe(0);
  });
});

describe("an input that cannot be read", () => {
  it.each<[string, World, string]>([
    ["the table is not in the base", { table: undefined }, "tools/gate/security-paths.tsv"],
    ["the table is broken", { table: "a\n" }, "tools/gate/security-paths.tsv"],
    ["there is no merge base", { fork: undefined }, "git merge-base"],
    ["the state of the work tree is unknown", { status: undefined }, "git status"],
    ["a change is not committed", { status: ` M ${A}\0` }, "commit していない変更が在る。commit してから流す"],
    ["a test file is not tracked", { others: "packages/x/src/__tests__/new.test.ts\0" }, "commit していない変更が在る。commit してから流す"],
    ["the files that are not tracked are unknown", { others: undefined }, "git ls-files"],
    ["the tracked files are unknown", { tracked: undefined }, "git ls-files"],
  ])("exits with 2 before anything runs when %s", async (_name, world, words) => {
    for (const changes of [[`M${A}`], []]) {
      const r = await start({ changes, ...world });
      expect([r.code, r.started]).toEqual([2, []]);
      expect(r.first?.startsWith("流れていない: ")).toBe(true);
      expect(r.first).toContain(words);
    }
  });

  it.each([[[]], [[BASE, "x"]], [["--help"]]])("exits with 2 and shows the usage for the arguments %j", async (argv) => {
    const r = await start({ changes: [`M${A}`] }, argv);
    expect([r.code, r.started, r.asked, r.first]).toEqual([2, [], [], "流れていない: base の commit を 1 つ渡す"]);
    expect(r.text).toContain("usage: mutation <base>");
  });
});

describe("what git is asked", () => {
  it("reads the table from the base, and the diff from the merge base to HEAD without renames", async () => {
    const r = await start({ changes: [`M${A}`], run: ended({ [A]: [KILLED] }) });
    expect(r.asked).toContainEqual(["show", `${BASE}:tools/gate/security-paths.tsv`]);
    expect(r.asked).toContainEqual(["merge-base", BASE, HEAD]);
    const diffs = r.asked.filter(([command]) => command === "diff");
    expect(diffs).toHaveLength(2);
    for (const words of diffs) expect(words).toEqual(expect.arrayContaining(["--no-renames", FORK, HEAD]));
  });

  it("uses the rows of the base", async () => {
    const listed = await start({ changes: [`M${A}`], table: TABLE, run: ended({ [A]: [KILLED] }) });
    const unlisted = await start({ changes: [`M${A}`], table: "docs/**\tx\n" });
    expect([listed.started.length, unlisted.started.length]).toEqual([1, 0]);
  });
});
