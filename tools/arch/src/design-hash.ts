import { createHash } from "node:crypto";
import { finding } from "./finding.ts";
import type { Finding, Snapshot } from "./finding.ts";

const LIST = "arch/v3/design-files.sha256";
const DIR = "arch/v3/";
const LINE = /^([0-9a-f]{64}) {2}(\S+)$/;
/** What reading a file as UTF-8 puts in place of a byte that is not UTF-8: a text without it has the bytes of its file. */
const REPLACEMENT = "\uFFFD";

/** The sha256 of a text as `sha256sum` prints it (the text is what the file holds, read as UTF-8). */
const sha256 = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");

const BOOK = "interfaces.md";
/** A mark line of the book, with its line feed: an entry path and maybe a list of names, each in backticks, none with a backtick or white space. */
const MARK = /^Landed: `[^`\s]+`(: `[^`\s]+`(, `[^`\s]+`)*)?\n?$/;
const FENCE_END = /^```\n?$/;

/** The book as it is hashed: without each run of mark lines outside code fences and the one empty line right after it (fences as the book reader reads them). */
const withoutMarks = (book: string): string => {
  let fenced = false;
  let marked = false;
  return book
    .split(/(?<=\n)/)
    .filter((line) => {
      const mark = !fenced && MARK.test(line);
      const dropped = mark || (marked && line === "\n");
      fenced = fenced ? !FENCE_END.test(line) : line.startsWith("```");
      marked = mark;
      return !dropped;
    })
    .join("");
};

/** The names of the tracked files directly under `arch/v3/`, the list aside: each needs a line. */
const designFiles = (paths: readonly string[]): string[] =>
  paths.filter((path) => path.startsWith(DIR) && path !== LIST).map((path) => path.slice(DIR.length)).filter((name) => !name.includes("/"));

/** The lines of the list: a final line feed ends the last line and does not start another one. */
const linesOf = (text: string): string[] => (text.endsWith("\n") ? text.slice(0, -1) : text).split("\n");

const named = (report: (message: string) => Finding, name: string, hash: string, files: Snapshot, paths: readonly string[]): Finding[] => {
  const text = files[`${DIR}${name}`];
  if (!paths.includes(`${DIR}${name}`) || text === undefined) return [report(`${name} is not a tracked file of arch/v3`)];
  if (text.includes(REPLACEMENT)) return [report(`${name} holds U+FFFD or bytes that are not UTF-8, so its sha256 cannot be checked from the snapshot`)];
  return sha256(name === BOOK ? withoutMarks(text) : text) === hash ? [] : [report(`${name} has another sha256 than the list says`)];
};

/**
 * The check `design-hash` (briefs ST-124, ST-135): every line of `arch/v3/design-files.sha256` is `<64 hex digits>  <file name>` and says the
 * sha256 of a tracked file of `arch/v3/` (of the book, without its mark lines); a name with a `/` or a `..`, a file that is not tracked, a file named twice and a file whose text holds U+FFFD (its bytes cannot be hashed from the text) are findings.
 * So are a tracked file directly under `arch/v3/` without a line, no list while there is such a file, and a tracked list whose text cannot be read. Reads nothing but the list and the files it names.
 */
export const designHashFindings = (files: Snapshot, paths: readonly string[]): Finding[] => {
  const list = files[LIST];
  const report = (message: string): Finding => finding("design-hash", LIST, message);
  const fixed = designFiles(paths);
  if (list === undefined) {
    if (paths.includes(LIST)) return [report("the list is tracked and its text cannot be read")];
    return fixed.length === 0 ? [] : [report("there is no list, and arch/v3 has a tracked file")];
  }
  const seen = new Set<string>();
  const wrong = linesOf(list).flatMap((text, index) => {
    const match = LINE.exec(text);
    if (match === null) return [report(`line ${index + 1} is not "<64 hex digits>  <file name>"`)];
    const [, hash = "", name = ""] = match;
    if (name.includes("/") || name.includes("..")) return [report(`${name} is a path, not a file name of arch/v3`)];
    if (seen.has(name)) return [report(`${name} is named twice`)];
    seen.add(name);
    return named(report, name, hash, files, paths);
  });
  return [...wrong, ...fixed.filter((name) => !seen.has(name)).map((name) => report(`${name} has no line in the list`))];
};
