import type { Item } from "./parsers/types.ts";

const MAX_ITEMS = 20;
const MAX_LINES = 8;

const itemLines = (item: Item): string[] => [`  ${item.head}`, ...item.lines.slice(0, MAX_LINES).map((line) => `    ${line}`)];

/** The failure report of 4.1 step 6, after the head line: at most 20 items of 8 further lines, the count of the cut ones, the log path. */
export const failureLines = (head: string, items: readonly Item[], logPath: string): string[] => {
  const cut = items.length - MAX_ITEMS;
  return [head, ...items.slice(0, MAX_ITEMS).flatMap(itemLines), ...(cut > 0 ? [`… and ${cut} more`] : []), `log ${logPath}`];
};

/** The one line of a run that exits 0 (4.1 step 5). */
export const okLine = (row: string, summary: readonly string[], millis: number, logPath: string): string =>
  [`${row}: ok`, ...summary, `${(millis / 1000).toFixed(1)}s`, `log ${logPath}`].join(", ");
