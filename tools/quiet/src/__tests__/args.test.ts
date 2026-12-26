import { describe, expect, it } from "vitest";
import { matchCommand, usageLines } from "../../../shared/src/commands.ts";
import { wrongCounts } from "../../../shared/src/__tests__/wrong-counts.ts";
import { commands } from "../commands.table.ts";
import { exits, lockOf, NAMES, runMain } from "./support.ts";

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

  it("drops one leading `--` among the extra arguments, as `npm run quiet -- legacy:lint --fix` and `quiet legacy:lint -- --fix` both give", async () => {
    const { fake } = await runMain(["legacy:lint", "--", "--fix"], { script: exits(0) });
    expect(fake.ran[0]?.args).toEqual(["run", "lint:spec-tools", "--fix"]);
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

describe("the rows that take no extra argument (row 15, ST-202)", () => {
  const NONE = ["v3:test", "v3:db", "v3:lint"] as const;
  const EXTRA: readonly (readonly string[])[] = [
    ["-t", "x"], ["tools/"], ["--exclude", "packages/**"], ["--shard=1/2"], ["--changed"], ["--passWithNoTests"], ["--dangerouslyIgnoreUnhandledErrors"], ["--coverage.enabled=false"],
    ["--reporter=x"], ["--outputFile.json=x"], ["--root", "x"], ["--config=x"], ["--help"], ["--rule", "complexity:off"], [""], ["--", "--", "x"],
  ];
  const cases = NONE.flatMap((row) => EXTRA.map((extra): readonly [string, readonly string[]] => [row, extra]));

  it.each(cases)("%s refuses %j with exit 2, runs nothing and creates no file", async (row: string, extra: readonly string[]) => {
    const { code, fake } = await runMain([row, ...extra], { script: exits(0) });
    expect(code).toBe(2);
    expect(fake.stdout()).toBe(`quiet: ${extra[0] ?? "no argument"} cannot be changed for ${row}\n`);
    expect(fake.mutations()).toEqual([]);
    expect(fake.ran).toEqual([]);
    expect(fake.files.size).toBe(0);
  });

  it.each(NONE)("control: %s starts its command when it is given no argument, with or without a lone `--`", async (row: string) => {
    for (const extra of [[], ["--"]]) expect((await runMain([row, ...extra], { script: exits(0) })).fake.ran).toHaveLength(1);
  });

  it("refuses before the lock: a lock that exists does not change the message", async () => {
    const { code, fake } = await runMain(["v3:test", "--root=x"], { files: { [lockOf("v3:test")]: "1" } });
    expect(code).toBe(2);
    expect(fake.stdout()).toBe("quiet: --root=x cannot be changed for v3:test\n");
    expect(fake.stdout()).not.toContain(REFUSED_LOCK);
  });

  it.each(EXTRA.filter((extra: readonly string[]) => extra[0] !== "--"))("hands %s on for a row that takes extra arguments", async (...extra: string[]) => {
    const { code, fake } = await runMain(["v3:arch", ...extra], { script: exits(0) });
    expect(code).toBe(0);
    expect(fake.ran[0]?.args).toEqual(["tools/arch/src/cli.ts", "check", ...extra]);
  });
});
