import { describe, expect, it } from "vitest";
import { matchCommand, usageLines } from "../../../shared/src/commands.ts";
import { wrongCounts } from "../../../shared/src/__tests__/wrong-counts.ts";
import { commands } from "../commands.table.ts";
import { exits, lockOf, NAMES, runMain, V3_TEST_ARGS } from "./support.ts";

const REFUSED_LOCK = "quiet: v3:test is already running";

describe("no row and an unknown row (row 7)", () => {
  it("prints the usage line and the names of the rows, and exits 2, when there is no argument", async () => {
    const { code, fake } = await runMain([]);
    expect(code).toBe(2);
    expect(fake.lines()[0]).toBe(usageLines("quiet", commands)[0]);
    for (const name of NAMES) expect(fake.stdout()).toContain(name);
    expect(fake.mutations()).toEqual([]);
  });

  it.each(wrongCounts(commands))("takes the count of the arguments from the table: prints the usage line and exits 2 for %s", async (_name, args) => {
    expect(matchCommand(commands, args)).toBeUndefined();
    const { code, fake } = await runMain(args);
    expect(code).toBe(2);
    expect(fake.lines()[0]).toBe(usageLines("quiet", commands)[0]);
    expect(fake.mutations()).toEqual([]);
  });

  it("reaches the handler of its command for one argument (the command of the row is started), and starts nothing for none", async () => {
    const one = await runMain(["v3:arch"]);
    expect(one.fake.ran).toHaveLength(1);
    const none = await runMain([]);
    expect(none.code).toBe(2);
    expect(none.fake.ran).toEqual([]);
    expect(none.fake.mutations()).toEqual([]);
  });

  it("prints `quiet: unknown row <name>` and the names of the rows, and exits 2, for a row that is not in the table", async () => {
    const { code, fake } = await runMain(["v3:nope", "-t", "x"]);
    expect(code).toBe(2);
    expect(fake.lines()[0]).toBe("quiet: unknown row v3:nope");
    for (const name of NAMES) expect(fake.stdout()).toContain(name);
    expect(fake.mutations()).toEqual([]);
  });

  it("does not take a leading `--` for a row", async () => {
    const { code, fake } = await runMain(["--"]);
    expect(code).toBe(2);
    expect(fake.lines()[0]).toBe("quiet: unknown row --");
  });
});

describe("the extra arguments (row 7, 4.1)", () => {
  it("appends the extra arguments to the arguments of the row, from the root", async () => {
    const { code, fake } = await runMain(["legacy:lint", "--fix", "src"], { script: exits(0) });
    expect(code).toBe(0);
    expect(fake.ran).toEqual([{ command: "npm", args: ["run", "lint:spec-tools", "--fix", "src"] }]);
  });

  it("drops one leading `--` among the extra arguments, as `npm run quiet -- v3:test -t x` and `quiet v3:test -- -t x` both give", async () => {
    const { fake } = await runMain(["v3:test", "--", "-t", "x"], { script: exits(0) });
    expect(fake.ran[0]?.args).toEqual([...V3_TEST_ARGS, "-t", "x"]);
  });

  it("drops only the first of two leading `--`", async () => {
    const { fake } = await runMain(["legacy:lint", "--", "--", "a"], { script: exits(0) });
    expect(fake.ran[0]?.args).toEqual(["run", "lint:spec-tools", "--", "a"]);
  });

  it("keeps a `--` that is not the first extra argument", async () => {
    const { fake } = await runMain(["legacy:lint", "a", "--", "b"], { script: exits(0) });
    expect(fake.ran[0]?.args).toEqual(["run", "lint:spec-tools", "a", "--", "b"]);
  });

  it("runs the row with its own arguments when there is no extra argument", async () => {
    const { fake } = await runMain(["v3:typecheck"], { script: exits(0) });
    expect(fake.ran).toEqual([{ command: "npx", args: ["tsc", "-b"] }]);
  });

  it("runs the row with its own arguments when the only extra argument is a lone `--`", async () => {
    const { fake } = await runMain(["v3:typecheck", "--"], { script: exits(0) });
    expect(fake.ran).toEqual([{ command: "npx", args: ["tsc", "-b"] }]);
  });
});

describe("the options that v3:test fixes (row 15)", () => {
  const refused: readonly (readonly [string, readonly string[], string])[] = [
    ["--reporter=x", ["--reporter=x"], "--reporter=x"],
    ["--reporter alone", ["--reporter"], "--reporter"],
    ["--outputFile=x", ["--outputFile=x"], "--outputFile=x"],
    ["--outputFile.json=x", ["--outputFile.json=x"], "--outputFile.json=x"],
    ["--output-file=x", ["--output-file=x"], "--output-file=x"],
    ["--output-file.json=x", ["--output-file.json=x"], "--output-file.json=x"],
    ["--root=x", ["--root=x"], "--root=x"],
    ["--root x", ["--root", "x"], "--root"],
    ["-r x", ["-r", "x"], "-r"],
    ["--config=x", ["--config=x"], "--config=x"],
    ["-c x", ["-c", "x"], "-c"],
  ];

  it.each(refused)("refuses %s with exit 2, runs nothing and creates no file", async (_name: string, extra: readonly string[], shown: string) => {
    const { code, fake } = await runMain(["v3:test", ...extra], { script: exits(0) });
    expect(code).toBe(2);
    expect(fake.stdout()).toBe(`quiet: ${shown} cannot be changed for v3:test\n`);
    expect(fake.mutations()).toEqual([]);
    expect(fake.files.size).toBe(0);
  });

  it.each(refused)("refuses %s after a leading `--` and after arguments that pass", async (_name: string, extra: readonly string[], shown: string) => {
    const { code, fake } = await runMain(["v3:test", "--", "-t", "x", ...extra], { script: exits(0) });
    expect(code).toBe(2);
    expect(fake.stdout()).toBe(`quiet: ${shown} cannot be changed for v3:test\n`);
    expect(fake.mutations()).toEqual([]);
  });

  it.each([["--help"], ["--rule", "complexity:off"], ["--no-inline-config=false"], ["tools"], ["--", "--suppress-all"]])("refuses every extra argument of a row that takes none: %s", async (...extra: string[]) => {
    const { code, fake } = await runMain(["v3:lint", ...extra], { script: exits(0) });
    expect(code).toBe(2);
    expect(fake.stdout()).toBe(`quiet: ${extra.find((a: string) => a !== "--") ?? ""} cannot be changed for v3:lint\n`);
    expect(fake.mutations()).toEqual([]);
    expect(fake.ran).toEqual([]);
  });

  it("runs a row that takes no extra argument when it is given none, with or without a lone `--`", async () => {
    for (const extra of [[], ["--"]]) expect((await runMain(["v3:lint", ...extra], { script: exits(0) })).fake.ran).toHaveLength(1);
  });

  it("refuses before the lock: a lock that exists does not change the message", async () => {
    const { code, fake } = await runMain(["v3:test", "--root=x"], { files: { [lockOf("v3:test")]: "1" } });
    expect(code).toBe(2);
    expect(fake.stdout()).toBe("quiet: --root=x cannot be changed for v3:test\n");
    expect(fake.stdout()).not.toContain(REFUSED_LOCK);
  });

  it.each([["--run"], ["--coverage"], ["-t", "x"], ["--reporterx"], ["--rootx"], ["-rx"], ["--config-file"]])("lets %s pass", async (...extra: string[]) => {
    const { code, fake } = await runMain(["v3:test", ...extra], { script: exits(0) });
    expect(code).not.toBe(2);
    expect(fake.ran.length).toBe(1);
    expect(fake.ran[0]?.args).toEqual([...V3_TEST_ARGS, ...extra]);
  });

  it.each(refused)("lets %s pass for a row with no fixed option", async (_name: string, extra: readonly string[]) => {
    const { code, fake } = await runMain(["v3:arch", ...extra], { script: exits(0) });
    expect(code).toBe(0);
    expect(fake.ran[0]?.args).toEqual(["tools/arch/src/cli.ts", "check", ...extra]);
  });
});
