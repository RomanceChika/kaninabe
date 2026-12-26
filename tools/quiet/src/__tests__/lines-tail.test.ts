import { describe, expect, it } from "vitest";
import { parseLines } from "../parsers/lines.ts";
import { parseTail } from "../parsers/tail.ts";
import { parseTsc } from "../parsers/tsc.ts";
import { fixture, lastLines, linesOfText, numbered, ROOT } from "./support.ts";
import type { Parsed } from "./support.ts";

const lines = (capture: string, exitCode: number): Parsed => parseLines({ capture, exitCode, root: ROOT });
const tail = (capture: string, exitCode: number): Parsed => parseTail({ capture, exitCode, root: ROOT });

describe("a parser that reads no results (ST-202)", () => {
  it("leaves the verdict to the exit code", () => {
    expect([lines("x\n", 0).green, tail("x\n", 0).green, parseTsc({ capture: "", exitCode: 0, root: ROOT }).green]).toEqual([true, true, true]);
  });
});

describe("the lines parser", () => {
  it("has no summary field on a recorded green output", () => {
    expect(lines(fixture("arch-green.txt"), 0).summary).toEqual([]);
  });

  it("gives, on a recorded red output, one item `output` holding every line of the capture", () => {
    const capture = fixture("arch-red.txt");
    const p = lines(capture, 1);
    expect(p.summary).toEqual([]);
    expect(p.items).toEqual([{ head: "output", lines: linesOfText(capture) }]);
    expect(p.items[0]?.lines.length).toBe(3);
  });

  it("keeps the empty lines inside, does not count the line feed that ends the capture as a line, and keeps a long capture whole", () => {
    expect(lines("a\n\nb\n", 1).items[0]?.lines).toEqual(["a", "", "b"]);
    expect(lines("a\nb", 1).items[0]?.lines).toEqual(["a", "b"]);
    expect(lines(`${numbered("l", 100).join("\n")}\n`, 1).items[0]?.lines).toEqual(numbered("l", 100));
  });

  it("gives an item with no line for an empty capture", () => {
    expect(lines("", 1).items).toEqual([{ head: "output", lines: [] }]);
  });
});

describe("the tail parser", () => {
  it("has no summary field on a recorded green output", () => {
    expect(tail(fixture("npm-green.txt"), 0).summary).toEqual([]);
  });

  it("gives, on a recorded red output, one item `last lines` holding the last 30 lines of the capture", () => {
    const capture = fixture("npm-red.txt");
    const p = tail(capture, 1);
    expect(p.summary).toEqual([]);
    expect(p.items.length).toBe(1);
    expect(p.items[0]?.head).toBe("last lines");
    expect(p.items[0]?.lines).toEqual(lastLines(capture, 30));
    expect(p.items[0]?.lines.length).toBe(30);
    expect(p.items[0]?.lines.at(-1)).toBe("lint: 2 problems found");
  });

  it.each([
    [29, 29],
    [30, 30],
    [31, 30],
  ])("holds the last lines of a capture of %i lines: %i of them", (count: number, kept: number) => {
    const all = numbered("line", count);
    const p = tail(`${all.join("\n")}\n`, 2);
    expect(p.items[0]?.lines).toEqual(all.slice(count - kept));
  });

  it("does not count the line feed that ends the capture, and gives no line for an empty capture", () => {
    expect(tail("a\nb", 1).items[0]?.lines).toEqual(["a", "b"]);
    expect(tail("", 1).items).toEqual([{ head: "last lines", lines: [] }]);
  });
});
