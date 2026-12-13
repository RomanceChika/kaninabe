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

/** Read only item 4. Consume the whole list and table so a repeated key or an extra row cannot be ignored. */
const scopeOf = (text: string): Scope | undefined => {
  const lines: string[] = [];
  let inBlock = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    // Unsupported fences are unreadable even inside a code block.
    if (/^[ \t]+(?:```|~~~)/.test(line) || line.startsWith("````") || line.startsWith("~~~")) return undefined;
    if (inBlock) {
      if (line === "```") inBlock = false;
      continue;
    }
    // Keep the opening line so item 4's strict grammar rejects any block.
    inBlock = line.startsWith("```");
    if (line) lines.push(line);
  }
  if (inBlock) return undefined;
  const headings = lines.filter((line) => /^##\s+4\./.test(line));
  if (headings.length !== 1 || headings[0] !== "## 4. Scope") return undefined;
  const start = lines.indexOf(headings[0]) + 1;
  const end = lines.findIndex((line, i) => i >= start && line.startsWith("## "));
  const [allow, deny, label, header, separator, ...rows] = lines.slice(start, end < 0 ? undefined : end);
  const may = globsOf(allow?.match(/^- may change:\s*(.*)$/)?.[1]);
  const mustNot = globsOf(deny?.match(/^- must not change:\s*(.*)$/)?.[1]);
  if (!may || !mustNot || label !== "- named:") return undefined;
  if (cellsOf(header ?? "").join("|") !== "path|change|why named") return undefined;
  const bars = cellsOf(separator ?? "");
  if (bars.length !== 3 || !bars.every((cell) => /^:?-+:?$/.test(cell))) return undefined;

  const named = new Map<string, Change>();
  for (const row of rows) {
    const cells = cellsOf(row);
    const [path, change, why] = cells;
    if (cells.length !== 3 || !path || !why || /[*?\[\]\x00-\x1f\x7f]/.test(path) || named.has(path)) return undefined;
    if (change !== "add" && change !== "edit" && change !== "delete") return undefined;
    named.set(path, change);
  }
  return { may, mustNot, named };
};

/** Compare the entire merge-base diff with item 4 of the head brief (ST-54). Only paths may appear in findings. */
export const briefScope = (input: ScopeInput): Finding[] => {
  if (input.unit === undefined || input.briefScope === undefined) return [];
  const { text, changes } = input.briefScope;
  const scope = scopeOf(text);
  if (!scope) return [finding("brief-unreadable", `docs/handoffs/${input.unit}.md`, "cannot read item 4 of the brief")];

  const found: Finding[] = [];
  const actual = new Map<string, Change>();
  for (const { path, status } of changes) {
    actual.set(path, status === "A" ? "add" : status === "D" ? "delete" : "edit");
    if (scope.named.has(path)) continue;
    const matches = (glob: string): boolean => globMatches(glob, path);
    if (!scope.may.some(matches) || scope.mustNot.some(matches)) found.push(finding("brief-outside", path, "outside the scope of the brief"));
  }
  for (const [path, change] of scope.named) {
    if (actual.get(path) !== change) found.push(finding("brief-change", path, "does not have the change named in the brief"));
  }
  return found;
};
