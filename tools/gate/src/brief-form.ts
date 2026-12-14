import { briefLines } from "./brief-text.ts";
import type { BriefLine } from "./brief-text.ts";
import { finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { castSchema, KINDS } from "./input.ts";
import type { ScopeInput } from "./input.ts";

const HEADINGS = [
  "Goal", "Base", "Read", "Scope", "Commits", "Procedure", "Facts", "Done when",
  "Review points", "Left to the implementer", "Not in this unit", "Stops",
].map((title, i) => `## ${i + 1}. ${title}`);

type Lines = readonly BriefLine[];
type Report = (rule: string, line: number) => void;

/** A missing line points to the heading (1 for the head or headings). A swap or an extra line points to the first mismatch. */
const orderError = (lines: Lines, expected: readonly string[], missing: number): number | undefined => {
  for (const [i, key] of expected.entries()) {
    const line = lines[i];
    if (line?.text === key) continue;
    if (!line) return missing;
    const skipped = expected.slice(i + 1).includes(line.text);
    if (skipped && !lines.some((l) => l.text === key)) return missing;
    return line.number;
  }
  return lines[expected.length]?.number;
};

const headOf = (lines: Lines, input: ScopeInput, report: Report): void => {
  const casts = lines.filter((l) => l.text.startsWith("Cast:"));
  const kinds = lines.filter((l) => l.text.startsWith("Kind:"));
  const cast = casts[0];
  const kind = kinds[0];
  const name = cast?.text.slice("Cast: ".length) ?? "default";
  const validCast = cast === undefined || (cast.text.startsWith("Cast: ") && castSchema.safeParse(name).success);
  const value = KINDS.find((k) => kind?.text === `Kind: ${k}`);
  const expected = ["title", "Version", ...(cast ? ["Cast"] : []), "Started", "Kind"];
  const title = `# Brief ${input.unit}: `;
  const keys = lines.map((line) => {
    const { text } = line;
    if (text.startsWith(title) && text.length > title.length) return { ...line, text: "title" };
    if (/^Version [0-9]+\.$/.test(text)) return { ...line, text: "Version" };
    if (line === cast && validCast) return { ...line, text: "Cast" };
    if (/^Started: [0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}Z$/.test(text)) return { ...line, text: "Started" };
    return { ...line, text: line === kind && value ? "Kind" : "" };
  });
  const error = orderError(keys, expected, 1);
  if (error !== undefined) report("head", error);
  if (kind && kinds.length === 1 && value && value !== input.kind) report("kind", kind.number);
  if (casts.length <= 1 && validCast && name !== (input.cast ?? "default")) report("cast", cast?.number ?? 1);
};

interface Item {
  readonly heading: number;
  readonly body: Lines;
}

const baseError = ({ heading, body }: Item): number | undefined => {
  let dev = false;
  let needs = false;
  for (const { text, number } of body) {
    if (text.startsWith("- dev: ")) {
      if (dev || !/^- dev: [0-9a-f]{40}(?![0-9a-fA-F])/.test(text)) return number;
      dev = true;
    }
    if (text.startsWith("- needs:")) {
      if (needs) return number;
      needs = true;
    }
  }
  return dev && needs ? undefined : heading;
};

/** Only the keys of the current item start fields. All other indented lines continue the preceding text. */
const entryError = ({ heading, body }: Item, numbered: boolean): number | undefined => {
  const expected = numbered ? ["expected:", "fails when:", "when:"] : ["expected:", "measured:"];
  let count = 0;
  let keys: BriefLine[] = [];
  let invalid: number | undefined;
  const currentError = () => {
    const order = orderError(keys, expected, invalid ?? heading);
    return invalid !== undefined && (order === undefined || invalid < order) ? invalid : order;
  };
  for (const line of body) {
    const { text, number } = line;
    const command = numbered ? /^[0-9]+\. command:/.test(text) : text.startsWith("- command:");
    if (command) {
      const error = count ? currentError() : undefined;
      if (error !== undefined) return error;
      count++;
      if (numbered && !text.startsWith(`${count}. `)) return number;
      keys = [];
      continue;
    }
    if (!count && numbered) continue;
    if (!count) return number;
    if (!/^[ \t]/.test(text)) {
      invalid ??= number;
      continue;
    }
    const field = text.replace(/^[ \t]+/, "");
    const key = expected.find((k) => field.startsWith(k));
    if (!key) continue;
    if (key === "when:" && !/^when: (planning|before the push|on the PR)$/.test(field)) invalid ??= number;
    keys.push({ text: key, number });
  }
  return currentError();
};

const itemError = (item: Item, n: number): number | undefined => {
  if (n === 2) return baseError(item);
  if (n === 7 || n === 8) return entryError(item, n === 8);
  const first = item.body[0];
  if (!first) return item.heading;
  if (!first.text.startsWith("- ")) return first.number;
  if (n === 3) return item.body.filter((l) => l.text.startsWith("- given:"))[1]?.number;
  return undefined;
};

/** ST-55, brief-writing.md rules 1 to 7. Item 4 belongs to brief-scope. */
export const briefForm = (input: ScopeInput): Finding[] => {
  if (input.unit === undefined || input.briefScope === undefined) return [];
  const path = `docs/handoffs/${input.unit}.md`;
  const { text, changes } = input.briefScope;
  const changed = changes.some((c) => c.path === path && (c.status === "A" || c.status === "M" || c.status === "T"));
  if (!changed && input.kind !== "module" && input.kind !== "contract") return [];
  const found: Finding[] = [];
  const report: Report = (rule, line) => {
    found.push(finding(`brief-form-${rule}`, path, `line ${line}`));
  };
  const lines = briefLines(text);
  if (typeof lines === "number") {
    report("file", lines);
    return found;
  }
  const headings = lines.flatMap((line, index) =>
    line.text === "##" || line.text.startsWith("## ") ? [{ ...line, index }] : []);
  headOf(lines.slice(0, headings[0]?.index), input, report);
  const error = orderError(headings, HEADINGS, 1);
  if (error !== undefined) {
    report("headings", error);
    return found;
  }
  const rules = new Set<string>();
  for (const [index, line] of headings.entries()) {
    const n = index + 1;
    if (n === 4) continue;
    const body = lines.slice(line.index + 1, headings[n]?.index);
    const at = itemError({ heading: line.number, body }, n);
    if (at === undefined) continue;
    const rule = n === 2 ? "base" : n === 7 ? "facts" : n === 8 ? "conditions" : "body";
    if (!rules.has(rule)) report(rule, at);
    rules.add(rule);
  }
  return found;
};
