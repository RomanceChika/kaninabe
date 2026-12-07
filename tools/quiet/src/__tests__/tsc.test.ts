import { describe, expect, it } from "vitest";
import { parseTsc } from "../parsers/tsc.ts";
import { fixture, linesOfText, numbered, ROOT } from "./support.ts";
import type { Item, Parsed } from "./support.ts";

const parse = (capture: string, exitCode = 1): Parsed => parseTsc({ capture, exitCode, root: ROOT });
const heads = (p: Parsed): string[] => p.items.map((i: Item) => i.head);
const E1 = "a.ts(1,1): error TS2322: first";
const E2 = "a.ts(2,3): error TS2322: second";

describe("the tsc parser: recorded outputs", () => {
  const red = fixture("tsc-red.txt");

  it("has no summary field", () => {
    expect(parse(red).summary).toEqual([]);
    expect(parse(fixture("tsc-green.txt"), 0).summary).toEqual([]);
  });

  it("gives one item per file with its error count in the head, in the order of the files", () => {
    const p = parse(red);
    expect(p.items.length).toBe(3);
    expect(p.items[0]?.head).toMatch(/src\/alpha\.ts.*\b2\b/);
    expect(p.items[1]?.head).toMatch(/src\/main\.ts.*\b1\b/);
    expect(p.items[2]?.head).toMatch(/src\/zeta\.ts.*\b2\b/);
  });

  it("keeps the error lines of a file in order, with the continuation lines after their error", () => {
    const all = linesOfText(red);
    const p = parse(red);
    expect(p.items[0]?.lines).toEqual(all.slice(0, 4));
    expect(p.items[1]?.lines).toEqual(all.slice(4, 5));
    expect(p.items[2]?.lines).toEqual(all.slice(5, 7));
    expect(p.items[0]?.lines[1]).toBe("  Types of property 'a' are incompatible.");
  });

  it("gives no item for a green run", () => {
    expect(parse(fixture("tsc-green.txt"), 0).items).toEqual([]);
  });

  it("drops the progress lines of -b, the blank lines and the indented line that follows no error", () => {
    const p = parse(fixture("tsc-verbose.txt"));
    expect(p.items.length).toBe(3);
    const kept = p.items.flatMap((i: Item) => i.lines);
    expect(kept.some((l: string) => l.includes("Projects in this build") || l.includes("* tsconfig.json") || l.includes("Building project"))).toBe(false);
    expect(kept.some((l: string) => l === "")).toBe(false);
    expect(kept.length).toBe(7);
  });

  it("gives an error with no file its own item, with its continuation lines", () => {
    const p = parse(fixture("tsc-nofile.txt"));
    expect(p.items.length).toBe(1);
    expect(p.items[0]?.head).toMatch(/no file.*\b1\b/);
    expect(p.items[0]?.lines).toEqual(linesOfText(fixture("tsc-nofile.txt")));
  });

  it("puts the item of the errors with no file first, whatever its place in the output", () => {
    const p = parse(`${red}${fixture("tsc-nofile.txt")}`);
    expect(p.items.length).toBe(4);
    expect(p.items[0]?.head).toMatch(/no file/);
    expect(p.items[1]?.head).toContain("src/alpha.ts");
    expect(p.items[3]?.head).toContain("src/zeta.ts");
  });
});

describe("the tsc parser: each bullet of 4.3", () => {
  it("reads `<file>(<line>,<col>): error TS<digits>: <text>` as an error line of the file, the file being the whole path", () => {
    const p = parse("tools/arch/src/a.ts(10,20): error TS2307: Cannot find module './x'.\n");
    expect(p.items.length).toBe(1);
    expect(p.items[0]?.head).toContain("tools/arch/src/a.ts");
    expect(p.items[0]?.lines).toEqual(["tools/arch/src/a.ts(10,20): error TS2307: Cannot find module './x'."]);
  });

  it("keeps a line that starts with a tab after its error, and a chain of continuation lines", () => {
    const p = parse(`${E1}\n\tdetail with a tab\n    deeper\n${E2}\n`);
    expect(p.items[0]?.lines).toEqual([E1, "\tdetail with a tab", "    deeper", E2]);
  });

  it("drops an indented line after an empty line, after the Found line and after the table of files", () => {
    const p = parse(`${E1}\n\n  stray after a blank line\nFound 1 error in a.ts\n   indented after Found\n\nErrors  Files\n     1  a.ts:1\n`);
    expect(p.items.length).toBe(1);
    expect(p.items[0]?.lines).toEqual([E1]);
  });

  it("drops a line that is neither an error line nor a continuation", () => {
    const p = parse(`[12:00:00 AM] Starting compilation\n${E1}\nsome other line\n${E2}\n`);
    expect(p.items[0]?.lines).toEqual([E1, E2]);
  });

  it("ends the chain at any non-indented line that is not an error line, so an indented line after it is dropped", () => {
    expect(parse(`${E1}\nsome other line\n  indented\n`).items[0]?.lines).toEqual([E1]);
    expect(parse(`${E1}\n  one\nFound 1 error.\n  two\n`).items[0]?.lines).toEqual([E1, "  one"]);
  });

  it("reads `error TS<digits>: <text>` with no file as an error line of the item `no file`, which comes first", () => {
    const p = parse(`${E1}\nerror TS18003: No inputs were found.\n${E2}\n`);
    expect(p.items.length).toBe(2);
    expect(p.items[0]?.head).toMatch(/no file.*\b1\b/);
    expect(p.items[0]?.lines).toEqual(["error TS18003: No inputs were found."]);
    expect(p.items[1]?.lines).toEqual([E1, E2]);
  });

  it("counts several errors with no file in the one item", () => {
    const p = parse("error TS1: one\nerror TS2: two\n");
    expect(p.items.length).toBe(1);
    expect(p.items[0]?.head).toMatch(/no file.*\b2\b/);
  });

  it("orders the files by their first error line and gathers a file's later errors into its item", () => {
    const b1 = "b.ts(1,1): error TS1: b one";
    const b2 = "b.ts(9,9): error TS1: b two";
    const p = parse(`${b1}\n${E1}\n${b2}\n`);
    expect(heads(p)).toEqual([expect.stringMatching(/b\.ts.*\b2\b/), expect.stringMatching(/a\.ts.*\b1\b/)]);
    expect(p.items[0]?.lines).toEqual([b1, b2]);
  });

  it("does not read a line without digits in the code, without a column, or with another kind as an error line", () => {
    const text = "a.ts(1,1): error TSX: text\na.ts(1): error TS1: text\na.ts(1,1): warning TS1: text\n";
    const p = parse(text);
    expect(p.items.length).toBe(1);
    expect(p.items[0]?.head).toBe("output");
  });

  it("gives, for a non-zero exit with no error line, one item `output` with the last 30 lines of the capture", () => {
    const capture = `${numbered("line", 40).join("\n")}\n`;
    const p = parse(capture);
    expect(p.items).toEqual([{ head: "output", lines: numbered("line", 40).slice(10) }]);
  });

  it("gives the whole capture when it is shorter than 30 lines, and no line for an empty one", () => {
    expect(parse("one\ntwo").items).toEqual([{ head: "output", lines: ["one", "two"] }]);
    expect(parse("", 3).items).toEqual([{ head: "output", lines: [] }]);
  });

  it("gives no `output` item when an error line was found", () => {
    expect(heads(parse(`noise\n${E1}\n`)).includes("output")).toBe(false);
  });

  it("gives no item at all for exit 0 with no error line", () => {
    expect(parse("progress only\n", 0).items).toEqual([]);
  });
});
