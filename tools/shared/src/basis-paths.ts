/** The class of a path in `basis-paths.tsv`: the list of which paths are basis and which are implementation. */
export type BasisClass = "basis" | "generated" | "implementation";

interface Row {
  readonly cls: BasisClass;
  /** The pattern cut at every `*`: one part is a literal path, more parts are literals with a run of characters between them. */
  readonly parts: readonly string[];
}

/** A list that the reader has accepted. */
export interface BasisList {
  readonly rows: readonly Row[];
}

/** A list that the reader refuses: a fixed rule text, and the line for a check of one line (never the line itself). */
export class BasisListError extends Error {
  readonly line: number | undefined;

  constructor(rule: string, line?: number) {
    super(line === undefined ? rule : `line ${line}: ${rule}`);
    this.line = line;
  }
}

const CLASSES: readonly BasisClass[] = ["basis", "generated", "implementation"];
const CONTROL = /[\u0000-\u001f\u007f]/;
const CHARACTERS = /[?[\]\\]/;

const NUL = "contains a NUL byte";
const NOT_UTF8 = "not UTF-8";
const NO_FINAL_LF = "no line feed at the end";
const BLANK = "blank line";
const COMMENT = "comment line";
const CARRIAGE_RETURN = "carriage return";
const CONTROL_CHARACTER = "control character";
const FIELDS = "not three tab-separated fields";
const UNKNOWN_CLASS = "unknown class";
const EMPTY_PATTERN = "empty pattern";
const EMPTY_REASON = "empty reason";
const SLASH = "pattern starts or ends with /";
const SEGMENT = "pattern has an empty, . or .. segment";
const PATTERN_CHARACTER = "pattern has a ?, [, ] or backslash";
const DUPLICATE = "duplicate pattern";

const patternFault = (pattern: string): string | undefined => {
  if (pattern.startsWith("/") || pattern.endsWith("/")) return SLASH;
  if (pattern.split("/").some((segment) => segment === "" || segment === "." || segment === "..")) return SEGMENT;
  return CHARACTERS.test(pattern) ? PATTERN_CHARACTER : undefined;
};

const fieldsFault = ([cls = "", pattern = "", reason = ""]: readonly string[]): string | undefined => {
  if (!CLASSES.some((known) => known === cls)) return UNKNOWN_CLASS;
  if (pattern === "") return EMPTY_PATTERN;
  return reason === "" ? EMPTY_REASON : patternFault(pattern);
};

/** The first fault of one line, in the order of the shell script, or nothing. */
const lineFault = (line: string): string | undefined => {
  if (line === "") return BLANK;
  if (line.startsWith("#")) return COMMENT;
  const bare = line.replaceAll("\t", "");
  if (bare.includes("\r")) return CARRIAGE_RETURN;
  if (CONTROL.test(bare)) return CONTROL_CHARACTER;
  const fields = line.split("\t");
  return fields.length === 3 ? fieldsFault(fields) : FIELDS;
};

/** The lines of a text, without the empty piece after a final line feed. */
const linesOf = (text: string): string[] => {
  const lines = text === "" ? [] : text.split("\n");
  if (text.endsWith("\n")) lines.pop();
  return lines;
};

/**
 * The list as text (UTF-8). It refuses every list that `scripts/classify-paths.sh` refuses, and a text that is not UTF-8, with one
 * error: the first fault in the order NUL byte, replacement character, the lines from the top, the missing final line feed.
 */
export const parseBasisPaths = (text: string): BasisList => {
  if (text.includes("\u0000")) throw new BasisListError(NUL);
  if (text.includes("�")) throw new BasisListError(NOT_UTF8);
  const seen = new Set<string>();
  const rows = linesOf(text).map((line, index): Row => {
    const fault = lineFault(line);
    if (fault !== undefined) throw new BasisListError(fault, index + 1);
    const [field = "", pattern = ""] = line.split("\t");
    const [cls = "basis"] = CLASSES.filter((known) => known === field); // `lineFault` has refused a class that is not one of these
    if (seen.has(pattern)) throw new BasisListError(DUPLICATE, index + 1);
    seen.add(pattern);
    return { cls, parts: pattern.split("*") };
  });
  if (text !== "" && !text.endsWith("\n")) throw new BasisListError(NO_FINAL_LF);
  return { rows };
};

/** Whether a pattern, cut at its `*`, matches the whole path: the first part at the start, the last at the end, the others in order between them. */
const matches = (parts: readonly string[], path: string): boolean => {
  const [first = "", ...rest] = parts;
  if (rest.length === 0) return path === first;
  const last = String(rest.pop());
  const end = path.length - last.length;
  if (!path.startsWith(first) || end < first.length || !path.endsWith(last)) return false;
  let at = first.length;
  for (const middle of rest) {
    const found = path.indexOf(middle, at);
    if (found < 0 || found + middle.length > end) return false;
    at = found + middle.length;
  }
  return true;
};

/** The class of a path: the first line whose pattern matches decides; no line is basis. */
export const basisClass = (list: BasisList, path: string): BasisClass => list.rows.find((row) => matches(row.parts, path))?.cls ?? "basis";
