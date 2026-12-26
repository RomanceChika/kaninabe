import { readFileSync } from "node:fs";
import { readDates } from "../../shared/src/dates.ts";
import { expectedHeadings, formOfHeadings, headingLines, isNeeds, tableError } from "./brief-light.ts";
import type { Form } from "./brief-light.ts";
import { readPlan } from "./brief-plan.ts";
import { briefLines } from "./brief-text.ts";
import type { BriefLine } from "./brief-text.ts";
import { finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { castSchema, KINDS } from "./input.ts";
import type { ScopeInput } from "./input.ts";

type Lines = readonly BriefLine[];
type Report = (rule: string, line: number) => void;

/** The text of the table that holds the start of the limit on `given` (undefined: not readable). The table is data; no time is written here. */
export type ReadTable = () => string | undefined;
/** A table that cannot be read throws, so the check stops and the brief is not passed (brief-writing.md, item 10). */
const readTable: ReadTable = () => readFileSync(new URL("../../../plan/dates.json", import.meta.url), "utf8");

/** The kind that may carry a `given` (brief-writing.md, "brief の位置づけ"): the brief that puts in a type or an interface that another unit's merge relies on. */
const GIVEN_KIND = "contract";
const GIVEN_LINE = /^- given: ?(.*)$/;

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

type CastLine = { cast: BriefLine | undefined; name: string; count: number; valid: boolean };
type KindLine = { kind: BriefLine | undefined; value: string | undefined; only: boolean };

/** The Cast line that counts (the first one), the cast name it gives, and whether the line is well formed with a name that is allowed. */
const castOf = (lines: Lines): CastLine => {
  const casts = lines.filter((l) => l.text.startsWith("Cast:"));
  const cast = casts[0];
  const name = cast?.text.slice("Cast: ".length) ?? "default";
  return { cast, name, count: casts.length, valid: cast === undefined || (cast.text.startsWith("Cast: ") && castSchema.safeParse(name).success) };
};

/** Each line of the head reduced to the key it plays (title, Version, Cast, Started, Kind, Needs), or to an empty text when it plays none. */
const headKeys = (lines: Lines, title: RegExp, { cast, valid }: CastLine, { kind, value }: KindLine, form: Form): BriefLine[] =>
  lines.map((line) => {
    const { text } = line;
    if (title.test(text)) return { ...line, text: "title" };
    if (/^Version [0-9]+\.$/.test(text)) return { ...line, text: "Version" };
    if (line === cast && valid) return { ...line, text: "Cast" };
    if (/^Started: [0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}Z$/.test(text)) return { ...line, text: "Started" };
    if (form !== "full" && isNeeds(text)) return { ...line, text: "Needs" };
    return { ...line, text: line === kind && value ? "Kind" : "" };
  });

/** The Kind line that counts (the first one) with the kind it names when the name is one of the known kinds, and whether it is the only Kind line. */
const kindOf = (lines: Lines): KindLine => {
  const kinds = lines.filter((l) => l.text.startsWith("Kind:"));
  const kind = kinds[0];
  return { kind, value: KINDS.find((k) => kind?.text === `Kind: ${k}`), only: kinds.length === 1 };
};

/** The line of a Cast that differs from the cast of the input: only one Cast line is judged here, and only when it is well formed. */
const castMismatch = ({ cast, name, count, valid }: CastLine, input: ScopeInput): number | undefined =>
  count <= 1 && valid && name !== (input.cast ?? "default") ? (cast?.number ?? 1) : undefined;

/** The line of the Kind that differs from the kind of the input: only a single Kind line with a known kind is judged here. */
const kindMismatch = ({ kind, value, only }: KindLine, input: ScopeInput): number | undefined =>
  kind && only && value && value !== input.kind ? kind.number : undefined;

/** The title of the unit of the input; without an input, which names no unit, the title of any unit. A line separator may start its text. */
const titleOf = (input?: ScopeInput): RegExp =>
  new RegExp(`^# Brief ${input ? String(input.unit).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : "[A-Za-z0-9-]+"}: .`, "s");

/** The form of the head, and with a scope input the comparison of its Kind and Cast with the input. */
const headOf = (lines: Lines, form: Form, report: Report, input?: ScopeInput): void => {
  const castLine = castOf(lines);
  const kindLine = kindOf(lines);
  const expected = ["title", "Version", ...(castLine.cast ? ["Cast"] : []), "Started", "Kind", ...(form !== "full" ? ["Needs"] : [])];
  const error = orderError(headKeys(lines, titleOf(input), castLine, kindLine, form), expected, 1);
  if (error !== undefined) report("head", error);
  if (!input) return;
  const kind = kindMismatch(kindLine, input);
  if (kind !== undefined) report("kind", kind);
  const cast = castMismatch(castLine, input);
  if (cast !== undefined) report("cast", cast);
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

export interface BriefEntry {
  readonly item: 7 | 8;
  readonly number: number;
  readonly command: string;
  expected: string;
  when: string;
}

export const times = ["planning", "before the push", "on the PR"];

/** The fields, the opening line and the rule of the entries of an item. */
const SHAPES = {
  7: { fields: ["expected:", "measured:"], prefix: /^- command:/, rule: "facts" },
  8: { fields: ["expected:", "fails when:", "when:"], prefix: /^[0-9]+\. command:/, rule: "conditions" },
} as const;

/** Starts the entry that the line `text` opens, and adds it to `entries`. The line is checked for its number and its command. */
const startEntry = (text: string, prefixLength: number, item: 7 | 8, entries: BriefEntry[], rule: string, number: number, report: Report): BriefEntry => {
  const index = entries.length + 1;
  if (item === 8 && !text.startsWith(`${index}. `)) report(rule, number);
  const command = /^ `([^`]+)`( |$)/.exec(text.slice(prefixLength))?.[1];
  if (command === undefined) report("command", number);
  const entry: BriefEntry = { item, number: index, command: command ?? "", expected: "", when: "" };
  entries.push(entry);
  return entry;
};

/** Reads the field that the indented line `text` starts, into `entry`. Returns the key of the field, or undefined when the line starts none. */
const readField = (entry: BriefEntry, text: string, fields: readonly string[], rule: string, number: number, report: Report): string | undefined => {
  const field = text.replace(/^[ \t]+/, "");
  const key = fields.find((k) => field.startsWith(k));
  if (key === "expected:") entry.expected = field.slice(key.length);
  if (key === "when:") {
    entry.when = field.slice(key.length + 1);
    if (!field.startsWith("when: ") || !times.includes(entry.when)) report(rule, number);
  }
  return key;
};

/** Only the keys of the current item start fields. All other indented lines continue the preceding text. */
const readEntries = ({ heading, body }: Item, item: 7 | 8, report: Report): BriefEntry[] => {
  const { fields, prefix, rule } = SHAPES[item];
  const entries: BriefEntry[] = [];
  let entry: BriefEntry | undefined;
  let keys: BriefLine[] = [];
  const checkFields = () => {
    const error = orderError(keys, fields, heading);
    if (error !== undefined) report(rule, error);
  };
  for (const { text, number } of body) {
    const start = prefix.exec(text);
    if (start) {
      if (entry) checkFields();
      entry = startEntry(text, start[0].length, item, entries, rule, number, report);
      keys = [];
      continue;
    }
    if (!entry && item === 8) continue;
    if (!entry || !/^[ \t]/.test(text)) {
      report(rule, number);
      continue;
    }
    const key = readField(entry, text, fields, rule, number, report);
    if (key) keys.push({ text: key, number });
  }
  checkFields();
  return entries;
};

/** The first line of the item that gives something other than `none`. */
const givenOf = (body: Lines): BriefLine | undefined =>
  body.find((l) => {
    const value = GIVEN_LINE.exec(l.text)?.[1];
    return value !== undefined && value !== "none";
  });

/** The time of the Started line when it has the form of one. */
const startedOf = (lines: Lines): string | undefined =>
  lines.map((l) => /^Started: ([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}Z)$/.exec(l.text)?.[1]).find((v) => v !== undefined);

/**
 * Rule 10: a `given` that is not `none` in a brief that was first written at or after the start of the limit, unless the kind of the brief may carry one.
 * Without a well formed Started line or a known Kind line there is nothing to compare. A table that cannot be read is not a pass.
 */
const givenRule = (lines: Lines, read: Item, report: Report, table: ReadTable): void => {
  const given = givenOf(read.body);
  const started = startedOf(lines);
  const { value: kind } = kindOf(lines);
  if (!given || started === undefined || kind === undefined || kind === GIVEN_KIND) return;
  const dates = readDates(table());
  if (dates.kind === "refused") report("dates", given.number);
  else if (started >= dates.dates.givenRestrictedFrom) report("given", given.number);
};

const itemError = (item: Item, n: number): number | undefined => {
  if (n === 2) return baseError(item);
  const first = item.body[0];
  if (!first) return item.heading;
  if (!first.text.startsWith("- ")) return first.number;
  if (n === 3) return item.body.filter((l) => l.text.startsWith("- given:"))[1]?.number;
  return undefined;
};

/** The form of an item other than 4, 7 and 8; the item 3 also carries rule 10. */
const formOf = (lines: Lines, item: Item, n: number, report: Report, table?: ReadTable): void => {
  const at = itemError(item, n);
  if (at !== undefined) report(n === 2 ? "base" : "body", at);
  if (n === 3) givenRule(lines, item, report, table ?? readTable);
};

type Heading = BriefLine & { readonly index: number };

interface Reading {
  readonly lines: Lines;
  readonly form: Form;
  readonly report: Report;
  readonly input: ScopeInput | undefined;
  readonly table: ReadTable | undefined;
}

/**
 * Reads the item `n`: the entries of items 7 and 8, and the form of the others when there is a scope input.
 * The light form has a table as its item 8 and no entry, and the form of its other items is read with or without a scope input.
 */
const readItem = ({ lines, form, report, input, table }: Reading, item: Item, n: number): BriefEntry[] => {
  if (form === "light" && n === 8) {
    const at = tableError(item.body, item.heading);
    if (at !== undefined) report("conditions", at);
    return [];
  }
  if (n === 7 || n === 8) return readEntries(item, n, report);
  if (n !== 4 && (input || form === "light")) formOf(lines, item, n, report, table);
  return [];
};

/** Reads each item that follows a heading. */
const readItems = (reading: Reading, headings: readonly Heading[]): BriefEntry[] =>
  headings.flatMap((line, index) => {
    const n = Number(line.text.slice(3, line.text.indexOf("."))); // the heading is one of the accepted headings here
    return readItem(reading, { heading: line.number, body: reading.lines.slice(line.index + 1, headings[index + 1]?.index) }, n);
  });

/** Without a scope input only the rules needed to run a brief apply (1, 3, 6, 7, 9), and all the rules of the form of a light brief and of a plan. */
export const readBrief = (text: string, report: Report, input?: ScopeInput, table?: ReadTable): BriefEntry[] => {
  const lines = briefLines(text);
  if (typeof lines === "number") {
    report("file", lines);
    return [];
  }
  const headings = headingLines(lines);
  const texts = headings.map((h) => h.text);
  const form = formOfHeadings(texts);
  if (input || form !== "full") headOf(lines.slice(0, headings[0]?.index), form, report, input);
  const error = orderError(headings, expectedHeadings(texts), 1);
  if (error !== undefined) {
    report("headings", error);
    return [];
  }
  if (form === "plan") {
    if (input) readPlan(lines, headings, report, input); // without a scope input only the head and the headings of a plan are read
    return [];
  }
  return readItems({ lines, form, report, input, table }, headings);
};

/** brief-writing.md rules 1 to 7, 9 and 10, the light form, and the head and the headings of the plan of an SBI. Item 4 belongs to brief-scope. `table` is for tests; the gate reads `plan/dates.json` itself. */
export const briefForm = (input: ScopeInput, table?: ReadTable): Finding[] => {
  if (input.unit === undefined || input.briefScope === undefined) return [];
  const path = `docs/handoffs/${input.unit}.md`;
  const { text, changes } = input.briefScope;
  const changed = changes.some((c) => c.path === path && (c.status === "A" || c.status === "M" || c.status === "T"));
  const carried = !changed && input.kind !== "module" && input.kind !== "contract"; // a brief carried from the base: only the questions left in a plan are read
  const found: Finding[] = [];
  const rules = new Set<string>();
  readBrief(text, (rule, line) => {
    if (rules.has(rule) || (carried && rule !== "plan-open")) return;
    rules.add(rule);
    found.push(finding(`brief-form-${rule}`, path, `line ${line}`));
  }, input, table);
  return found;
};
