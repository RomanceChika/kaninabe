import { describe, expect, it } from "vitest";
import { isWrap, matchCommand, syntaxOf, usageLines } from "../commands.ts";
import type { CommandRow, Handlers, OutsideRow } from "../commands.ts";

const rows = [
  { name: "run", summary: "s", args: [{ name: "base", summary: "b" }], when: ["hand"] },
  { name: "run fast", summary: "s", args: [], options: [{ name: "--n", summary: "n", value: "count" }, { name: "--all", summary: "a" }], when: ["hand"] },
  { name: "list", summary: "s", args: [{ name: "path", summary: "p", optional: true, repeat: true }], when: ["ci"] },
  { name: "add", summary: "s", args: [{ name: "name", summary: "n", repeat: true }, { name: "note", summary: "m", optional: true }], when: ["ci"] },
] as const satisfies readonly CommandRow[];

describe("usageLines (tool-interface.md: one function makes the usage of a program)", () => {
  it("writes `usage:` on the first line and the same width of blanks on the others, one line per command", () => {
    expect(usageLines("prog", rows)).toEqual([
      "usage: prog run <base>",
      "       prog run fast [--n <count>] [--all]",
      "       prog list [<path>...]",
      "       prog add <name>... [<note>]",
    ]);
  });

  it("leaves no double blank for a program with one command with an empty name", () => {
    expect(usageLines("quiet", [{ name: "", summary: "s", args: [{ name: "row", summary: "r" }], when: ["hand"] }])).toEqual(["usage: quiet <row>"]);
  });

  it("is no line for a table of no row, and the syntax of a row is its name and its arguments", () => {
    expect(usageLines("p", [])).toEqual([]);
    expect(syntaxOf(rows[0])).toBe("run <base>");
  });
});

describe("matchCommand", () => {
  it("takes the row with the most words in its name, and gives the arguments after the name", () => {
    expect(matchCommand(rows, ["run", "fast"])?.row.name).toBe("run fast");
    expect(matchCommand(rows, ["run", "abc"])).toEqual({ row: rows[0], rest: ["abc"] });
  });

  it("takes the row with the most words whichever place it has in the table", () => {
    const longFirst = [rows[1], rows[0]] as const;
    expect(matchCommand(longFirst, ["run", "fast"])?.row.name).toBe("run fast");
    expect(matchCommand(longFirst, ["run", "abc"])?.row.name).toBe("run");
  });

  it("matches the row with the empty name against any arguments that fit", () => {
    const one = [{ name: "", summary: "s", args: [{ name: "row", summary: "r" }], when: ["hand"] }] as const satisfies readonly CommandRow[];
    expect(matchCommand(one, ["x"])?.rest).toEqual(["x"]);
    expect(matchCommand(one, [])).toBeUndefined();
  });

  it.each([
    ["no argument", [], undefined],
    ["an unknown command", ["merge"], undefined],
    ["a missing argument", ["run"], undefined],
    ["an extra argument", ["run", "a", "b"], undefined],
    ["an optional repeated argument given none", ["list"], []],
    ["an optional repeated argument given many", ["list", "a", "b", "c"], ["a", "b", "c"]],
    ["a required repeated argument given none", ["add"], undefined],
    ["a required repeated argument given one", ["add", "x"], ["x"]],
  ])("answers %s", (_name, argv, rest) => {
    expect(matchCommand(rows, argv)?.rest).toEqual(rest);
  });

  it("does not read the arguments of a row as options (the programs of the table take none)", () => {
    expect(matchCommand(rows, ["run", "--x"])?.rest).toEqual(["--x"]);
  });
});

describe("isWrap", () => {
  it("tells a row that wraps a program from a row with its own summary", () => {
    const wrap: OutsideRow = { name: "arch", wraps: "arch", when: ["hand"] };
    expect(isWrap(wrap)).toBe(true);
    expect(isWrap(rows[0])).toBe(false);
  });

  it("a row is a wrap or has a summary and arguments of its own, never both (the type refuses the mix)", () => {
    // @ts-expect-error a wrap has no summary
    const withSummary: OutsideRow = { name: "arch", wraps: "arch", summary: "Another summary.", when: ["hand"] };
    // @ts-expect-error a wrap has no arguments
    const withArgs: OutsideRow = { name: "arch", wraps: "arch", args: [], when: ["hand"] };
    // @ts-expect-error a wrap has no options
    const withOptions: OutsideRow = { name: "arch", wraps: "arch", options: [], when: ["hand"] };
    // @ts-expect-error a wrap has neither
    const withBoth: OutsideRow = { name: "arch", wraps: "arch", summary: "Another summary.", args: [], when: ["hand"] };
    const mixed = { name: "arch", wraps: "arch", summary: "Another summary.", args: [], when: ["hand"] } as const;
    // @ts-expect-error the mix is refused through a variable too, where no excess key is looked for
    const throughVariable: OutsideRow = mixed;
    // @ts-expect-error and through a spread
    const throughSpread: OutsideRow = { ...mixed };
    expect([withSummary, withArgs, withOptions, withBoth, throughVariable, throughSpread].every(isWrap)).toBe(true);
  });
});

describe("Handlers (a program writes its handlers as this type)", () => {
  const two = [
    { name: "a", summary: "s", args: [], when: ["hand"] },
    { name: "b", summary: "s", args: [], when: ["hand"] },
  ] as const satisfies readonly CommandRow[];

  it("has exactly one handler per row: a missing handler and an extra handler are type errors", () => {
    const exact: Handlers<typeof two> = { a: () => 0, b: () => 1 };
    // @ts-expect-error a row without a handler
    const missing: Handlers<typeof two> = { a: () => 0 };
    // @ts-expect-error a handler without a row
    const extra: Handlers<typeof two> = { a: () => 0, b: () => 1, c: () => 2 };
    expect([exact.a([]), exact.b(["x"]), Object.keys(missing).length, Object.keys(extra).length]).toEqual([0, 1, 1, 3]);
  });
});
