import { isPlanBrief } from "./brief-light.ts";
import { briefLines } from "./brief-text.ts";
import { finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { globMatches } from "./glob.ts";
import type { ScopeInput } from "./input.ts";

type Change = "add" | "edit" | "delete";

interface Scope {
  readonly may: readonly string[];
  readonly mustNot: readonly string[];
  readonly named: ReadonlyMap<string, Change>;
}

const globsOf = (value: string | undefined): string[] | undefined => {
  if (value === "none") return [];
  if (value === undefined || !/^`[^`]+`(?:\s*,\s*`[^`]+`)*$/.test(value)) return undefined;
  return value.slice(1, -1).split(/`\s*,\s*`/).map((glob) => glob.endsWith("/") ? glob + "**" : glob);
};

const cellsOf = (line: string): string[] =>
  line.startsWith("|") && line.endsWith("|") ? line.slice(1, -1).split("|").map((cell) => cell.trim()) : [];

/** The lines of item 4 of the brief, without its heading: undefined when the brief cannot be read or does not have exactly one item 4 with its heading. */
const itemFour = (text: string): string[] | undefined => {
  const read = briefLines(text);
  if (typeof read === "number") return undefined;
  const lines = read.map((line) => line.text);
  const headings = lines.filter((line) => /^##\s+4\./.test(line));
  if (headings.length !== 1 || headings[0] !== "## 4. Scope") return undefined;
  const start = lines.indexOf(headings[0]) + 1;
  const end = lines.findIndex((line, i) => i >= start && line.startsWith("## "));
  return lines.slice(start, end < 0 ? undefined : end);
};

/** Whether the header and the separator are those of the named table. */
const namedHead = (header: string | undefined, separator: string | undefined): boolean => {
  const bars = cellsOf(separator ?? "");
  return cellsOf(header ?? "").join("|") === "path|change|why named" && bars.length === 3 && bars.every((cell) => /^:?-+:?$/.test(cell));
};

/** The path and the change of a row of the named table: undefined when the row is malformed, the path is a pattern or is already named, or the change is not add, edit or delete. */
const namedRow = (row: string, named: ReadonlyMap<string, Change>): [string, Change] | undefined => {
  const cells = cellsOf(row);
  const [path, change, why] = cells;
  if (cells.length !== 3 || !path || !why || /[*?\[\]\x00-\x1f\x7f]/.test(path) || named.has(path)) return undefined;
  return change === "add" || change === "edit" || change === "delete" ? [path, change] : undefined;
};

/** The paths of the named table with their changes: undefined when the table has other columns or a row that `namedRow` refuses. */
const namedOf = (header: string | undefined, separator: string | undefined, rows: readonly string[]): Map<string, Change> | undefined => {
  if (!namedHead(header, separator)) return undefined;
  const named = new Map<string, Change>();
  for (const row of rows) {
    const entry = namedRow(row, named);
    if (entry === undefined) return undefined;
    named.set(...entry);
  }
  return named;
};

/** Read only item 4. Consume the whole list and table so a repeated key or an extra row cannot be ignored. */
const scopeOf = (text: string): Scope | undefined => {
  const body = itemFour(text);
  if (body === undefined) return undefined;
  const [allow, deny, label, header, separator, ...rows] = body;
  const may = globsOf(allow?.match(/^- may change:\s*(.*)$/)?.[1]);
  const mustNot = globsOf(deny?.match(/^- must not change:\s*(.*)$/)?.[1]);
  if (!may || !mustNot || label !== "- named:") return undefined;
  const named = namedOf(header, separator, rows);
  return named === undefined ? undefined : { may, mustNot, named };
};

/** The paths of the changes that are neither named nor inside what the brief may change, or that are inside what it must not change. */
const outsideFindings = (scope: Scope, changes: readonly { path: string }[]): Finding[] => {
  const found: Finding[] = [];
  for (const { path } of changes) {
    if (scope.named.has(path)) continue;
    const matches = (glob: string): boolean => globMatches(glob, path);
    if (!scope.may.some(matches) || scope.mustNot.some(matches)) found.push(finding("brief-outside", path, "outside the scope of the brief"));
  }
  return found;
};

/** The change that each path has in the diff (the last change of a path counts). */
const actualChanges = (changes: readonly { path: string; status: string }[]): Map<string, Change> =>
  new Map(changes.map(({ path, status }): [string, Change] => [path, status === "A" ? "add" : status === "D" ? "delete" : "edit"]));

/**
 * Compare the entire merge-base diff with item 4 of the head brief (ST-54). Only paths may appear in findings.
 * The plan of an SBI has no item 4, and its list of files is not compared yet (docs/known-gaps/work-flow-checks-not-built.md).
 */
export const briefScope = (input: ScopeInput): Finding[] => {
  if (input.unit === undefined || input.briefScope === undefined) return [];
  const { text, changes } = input.briefScope;
  if (isPlanBrief(text)) return [];
  const scope = scopeOf(text);
  if (!scope) return [finding("brief-unreadable", `docs/handoffs/${input.unit}.md`, "cannot read item 4 of the brief")];

  const found = outsideFindings(scope, changes);
  const actual = actualChanges(changes);
  for (const [path, change] of scope.named) {
    if (actual.get(path) !== change) found.push(finding("brief-change", path, "does not have the change named in the brief"));
  }
  return found;
};
