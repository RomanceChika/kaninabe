import { describe, expect, it } from "vitest";
import { matchCommand, syntaxOf, usageLines } from "../commands.ts";
import type { CommandRow } from "../commands.ts";

const briefRun = {
  name: "brief-run",
  summary: "Run the commands of a brief.",
  args: [{ name: "brief path", summary: "The brief to read." }],
  options: [
    { name: "--items", value: "n", summary: "Item number." },
    { name: "--when", value: "w", summary: "When to run." },
    { name: "--only", value: "n", summary: "Entry number." },
    { name: "--var", value: "name=value", summary: "Variable assignment." },
    { name: "--timeout", value: "s", summary: "Timeout in seconds." },
  ],
  when: ["hand"],
} as const satisfies CommandRow;

describe("matchCommand with options (ST-56)", () => {
  it.each([
    ["an option after the path", ["a.md", "--items", "7"]],
    ["an option before the path", ["--items", "7", "a.md"]],
    ["an option word as the value", ["a.md", "--items", "--when"]],
    ["several options", ["a.md", "--items", "8", "--when", "before the push", "--only", "1", "--var", "BASE=x", "--timeout", "5"]],
  ])("keeps all words after the name for %s", (_name, rest) => {
    expect(matchCommand([briefRun], ["brief-run", ...rest])).toEqual({ row: briefRun, rest });
  });

  it.each([
    ["no path", ["--items", "7"]],
    ["two paths", ["a.md", "b.md"]],
    ["an unknown option after the path", ["a.md", "--nope", "1"]],
    ["an unknown option in place of the path", ["--nope"]],
    ["a missing value after the path", ["a.md", "--items"]],
    ["a missing value and no path", ["--items"]],
  ])("rejects %s", (_name, rest) => {
    expect(matchCommand([briefRun], ["brief-run", ...rest])).toBeUndefined();
  });

  it("leaves the word after a flag for the positional argument", () => {
    const row = { ...briefRun, name: "read", options: [{ name: "--all", summary: "Read all." }] };
    expect(matchCommand([row], ["read", "--all", "a.md"])).toEqual({ row, rest: ["--all", "a.md"] });
  });

  it("counts --x as a positional argument for a row without options", () => {
    const row = { name: "read", summary: "Read a brief.", args: briefRun.args, when: ["hand"] } as const;
    expect(matchCommand([row], ["read", "--x"])).toEqual({ row, rest: ["--x"] });
  });
});

describe("syntaxOf and usageLines with options", () => {
  const syntax = "brief-run <brief path> [--items <n>] [--when <w>] [--only <n>] [--var <name=value>] [--timeout <s>]";

  it("shows the value name of each option in the syntax", () => {
    expect(syntaxOf(briefRun)).toBe(syntax);
  });

  it("shows the options in the usage line", () => {
    expect(usageLines("gate", [briefRun])).toEqual([`usage: gate ${syntax}`]);
  });
});
