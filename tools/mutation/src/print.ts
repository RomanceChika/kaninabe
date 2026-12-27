import type { Row } from "./report.ts";
import type { NotRun } from "./targets.ts";

const LONGEST = 120;

/** A text of the code as one cell of a Markdown table: a code span on one line, in more backquotes than the text holds in a row. */
export const codeCell = (text: string): string => {
  if (text === "") return "(空)";
  if (/^ +$/.test(text)) return `(空白 ${text.length})`;
  const cut = text.slice(0, LONGEST);
  const line = cut.replace(/\r?\n/g, "↵").replaceAll("|", "\\|");
  const longest = Math.max(0, ...[...line.matchAll(/`+/g)].map(([run]) => run.length));
  const fence = "`".repeat(longest + 1);
  const space = longest === 0 ? "" : " ";
  return `${fence}${space}${line}${space}${fence}${cut === text ? "" : "…"}`;
};

/** The table of the rows. The last cell is empty: the reader writes there why nothing is wrong, or which test was added. */
export const rowLines = (rows: readonly Row[]): string[] => [
  "| file | 行 | 変え方 | 変える前 | 変えた後 | 状態 | 件数 | 分類 |",
  "|---|---|---|---|---|---|---|---|",
  ...rows.map((r) => `| ${codeCell(r.path)} | ${r.line} | ${r.mutatorName} | ${codeCell(r.before)} | ${codeCell(r.after)} | ${r.status} | ${r.count} |  |`),
];

/** A part of the output under its heading, or nothing when it has no lines. */
const section = (title: string, lines: readonly string[]): string[] => (lines.length === 0 ? [] : ["", `### ${title}`, "", ...lines]);

export const leftSection = (rows: readonly Row[]): string[] => section("残った変更と、時間切れの変更", rows.length === 0 ? [] : rowLines(rows));

export const untouchedSection = (files: readonly { readonly path: string; readonly lines: readonly number[] }[]): string[] =>
  section("変更が 1 つも始まらない、差分の行(手の対照が要る)", files.filter(({ lines }) => lines.length > 0).map(({ path, lines }) => `- ${codeCell(path)}: ${lines.join(", ")}`));

export const notRunSection = (files: readonly NotRun[]): string[] =>
  section("流れていない file(手の対照が要る)", files.map(({ path, reason }) => `- ${codeCell(path)}: ${reason}`));
