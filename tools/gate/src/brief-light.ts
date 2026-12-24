import { briefLines } from "./brief-text.ts";
import type { BriefLine } from "./brief-text.ts";

/** The light form, or one of the two forms that have the items in full (the old and the new one). */
export type Form = "light" | "full";

// The headings of the three forms of a brief, and what only the light form has (brief-writing.md, "軽い形"):
// the head with the line Needs, four items, and a table as its Done when.

/** The old form has all twelve items. The new form keeps their numbers, has nine of them and may have Facts (brief-writing.md, "形"). */
const OLD = [
  "Goal", "Base", "Read", "Scope", "Commits", "Procedure", "Facts", "Done when",
  "Review points", "Left to the implementer", "Not in this unit", "Stops",
].map((title, i) => `## ${i + 1}. ${title}`);
const OLD_ONLY = new Set(["## 5. Commits", "## 9. Review points"]);
const FACTS = "## 7. Facts";

/** The light form has four of the items. A heading that the new form has and the light form does not makes a brief a new form one. */
const LIGHT = OLD.filter((text) => /^## (1|4|8|12)\. /.test(text));
const NEW_ONLY = new Set(OLD.filter((text) => !OLD_ONLY.has(text) && !LIGHT.includes(text)));

/** An old-only heading decides the old form, else a new-only one the new form, else the light form applies. */
export const formOfHeadings = (found: readonly string[]): Form => (found.some((text) => OLD_ONLY.has(text) || NEW_ONLY.has(text)) ? "full" : "light");

/** The new form has Facts only when the brief has its heading. */
export const expectedHeadings = (found: readonly string[]): string[] => {
  if (formOfHeadings(found) === "light") return LIGHT;
  if (found.some((text) => OLD_ONLY.has(text))) return OLD;
  return OLD.filter((text) => !OLD_ONLY.has(text) && (text !== FACTS || found.includes(FACTS)));
};

/** The lines that are headings of items (`## ` and a bare `##`), each with its place among the lines. */
export const headingLines = (lines: readonly BriefLine[]): (BriefLine & { readonly index: number })[] =>
  lines.flatMap((line, index) => (line.text === "##" || line.text.startsWith("## ") ? [{ ...line, index }] : []));

/** Whether the text of a brief is one that is read as the light form. */
export const isLightBrief = (text: string): boolean => {
  const lines = briefLines(text);
  return typeof lines !== "number" && formOfHeadings(headingLines(lines).map((h) => h.text)) === "light";
};

const ID = /^[A-Za-z0-9-]+$/;

/** Whether the line is the line Needs with `none`, or with the ids of units separated by `, `. */
export const isNeeds = (text: string): boolean => {
  if (!text.startsWith("Needs: ")) return false;
  const ids = text.slice("Needs: ".length).split(", ");
  return ids.every((id) => ID.test(id)) && (ids.length === 1 || !ids.includes("none"));
};

const SEPARATOR_CELL = /^[ \t]*:?-+:?[ \t]*$/;

/** The cells of a row that starts and ends with `|`. Every `|` of a row separates, and `\` has no special meaning. */
const cellsOf = (text: string): string[] => text.slice(1, -1).split("|");

const isClosed = (l: BriefLine): boolean => l.text.startsWith("|") && l.text.endsWith("|");

/**
 * The first row whose number of columns is below two or differs from the number that most rows have,
 * so that the one row that differs is named even when it is the header.
 */
const columnError = (lines: readonly BriefLine[]): number | undefined => {
  const counts = lines.map((l) => cellsOf(l.text).length);
  const rowsWith = (count: number): number => counts.filter((c) => c === count).length;
  const usual = counts.reduce((best, count) => (rowsWith(count) > rowsWith(best) ? count : best), 0);
  return lines.find((_, i) => counts[i] !== usual || usual < 2)?.number;
};

/**
 * The line that breaks the table of Done when: a header row, a separator row and one or more rows. Each row starts and ends
 * with `|`, the cells of the separator row are hyphens with at most one `:` on each side, and all rows have the same number
 * of columns, two or more. The names of the columns and the contents of the cells are not read.
 * `lines` are the nonempty lines of the item. A missing line points to the heading.
 */
export const tableError = (lines: readonly BriefLine[], heading: number): number | undefined => {
  const open = lines.find((l) => !isClosed(l));
  if (open) return open.number;
  const separator = lines[1];
  if (separator && !cellsOf(separator.text).every((cell) => SEPARATOR_CELL.test(cell))) return separator.number;
  return lines.length < 3 ? heading : columnError(lines);
};
