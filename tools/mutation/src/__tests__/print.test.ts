import { describe, expect, it } from "vitest";
import { codeCell, rowLines } from "../print.ts";

describe("a cell of the table", () => {
  it.each([
    ["plain text", "a < b", "`a < b`"],
    ["a line end", "{\n  a;\r\n}", "`{↵  a;↵}`"],
    ["a vertical bar", "a || b", "`a \\|\\| b`"],
    ["a backquote", "`x`", "`` `x` ``"],
    ["a run of backquotes", "a```b", "```` a```b ````"],
    ["nothing", "", "(空)"],
    ["only spaces", "  ", "(空白 2)"],
    ["a space at one end", " a", "` a`"],
    ["a space at the other end", "a ", "`a `"],
  ])("holds %s on one line", (_name, text, cell) => {
    expect(codeCell(text)).toBe(cell);
  });

  it("cuts a long text and says so", () => {
    expect(codeCell("x".repeat(120))).toBe(`\`${"x".repeat(120)}\``);
    expect(codeCell("x".repeat(121))).toBe(`\`${"x".repeat(120)}\`…`);
  });
});

it("has the same number of cells in every row, whatever a change holds, and an empty cell for the reader", () => {
  const row = { path: "a.ts", line: 3, mutatorName: "M", before: "a | `b`\nc", after: "", status: "Survived", count: 2 };
  expect(rowLines([row])).toEqual([
    "| file | 行 | 変え方 | 変える前 | 変えた後 | 状態 | 件数 | 分類 |",
    "|---|---|---|---|---|---|---|---|",
    "| `a.ts` | 3 | M | `` a \\| `b`↵c `` | (空) | Survived | 2 |  |",
  ]);
});
