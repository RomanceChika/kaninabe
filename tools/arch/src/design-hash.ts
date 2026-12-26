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
/** The part of the book before its first section. */
const START = `${BOOK}#start`;
/** A section heading of the book, as the book reader reads it. */
const SECTION = /^## (\d+)\. /;
/** A mark line of the book, with its line feed: an entry path and maybe a list of names, each in backticks, none with a backtick, white space or U+FFFD. */
const MARK = /^Landed: `[^`\s\uFFFD]+`(: `[^`\s\uFFFD]+`(, `[^`\s\uFFFD]+`)*)?\n?$/;
const FENCE_END = /^```\n?$/;

/** What one line of the list stands for: a design file, or a part of the book. */
interface Part {
  readonly name: string;
  readonly text: string;
}

/** The lines of the book that are hashed: all but each run of mark lines outside code fences and the one empty line right after it (fences as the book reader reads them). */
const hashedLines = (book: string): { line: string; fenced: boolean }[] => {
  let inFence = false;
  let marked = false;
  return book.split(/(?<=\n)/).flatMap((line) => {
    const fenced = inFence;
    const mark = !fenced && MARK.test(line);
    const dropped = mark || (marked && line === "\n");
    inFence = fenced ? !FENCE_END.test(line) : line.startsWith("```");
    marked = mark;
    return dropped ? [] : [{ line, fenced }];
  });
};

/** The parts of the book, in its order: the text before the first section, then each section with its heading. Put together they are the hashed lines of the book. */
const partsOfBook = (book: string): Part[] => {
  let part = { name: START, text: "" };
  const parts = [part];
  for (const { line, fenced } of hashedLines(book)) {
    const section = fenced ? undefined : SECTION.exec(line)?.[1];
    if (section !== undefined) {
      part = { name: `${BOOK}#${section}`, text: "" };
      parts.push(part);
    }
    part.text += line;
  }
  return parts;
};

/** The names of the tracked files directly under `arch/v3/`, the list aside: each needs a line, the book one line per part. */
const designFiles = (paths: readonly string[]): string[] =>
  paths.filter((path) => path.startsWith(DIR) && path !== LIST).map((path) => path.slice(DIR.length)).filter((name) => !name.includes("/"));

/** The parts of a tracked design file; none when its text cannot be read. */
const partsOf = (files: Snapshot, name: string): Part[] => {
  const text = files[`${DIR}${name}`];
  if (text === undefined) return [];
  return name === BOOK ? partsOfBook(text) : [{ name, text }];
};

/** The lines of the list: a final line feed ends the last line and does not start another one. */
const linesOf = (text: string): string[] => (text.endsWith("\n") ? text.slice(0, -1) : text).split("\n");

interface Entry {
  readonly hash: string;
  readonly name: string;
}

type Read = Entry | string;

/** One line of the list, or what is wrong with it. The lines alternate with empty ones, so two changes of two neighbours do not touch (git merges them). */
const readLine = (text: string, index: number): Read[] => {
  const empty = index % 2 === 1;
  if (empty) return text === "" ? [] : [`line ${index + 1} is not empty: an empty line stands between two lines of the list`];
  const [, hash, name] = LINE.exec(text) ?? [];
  return [hash === undefined || name === undefined ? `line ${index + 1} is not "<64 hex digits>  <file name>"` : { hash, name }];
};

const isEntry = (read: Read): read is Entry => typeof read !== "string";

/** What is wrong with an entry that names `part` (nothing of that name in the design files: `undefined`). */
const judged = ({ hash, name }: Entry, part: Part | undefined): string[] => {
  if (name.includes("/") || name.includes("..")) return [`${name} is a path, not a file name of arch/v3`];
  if (part === undefined) return [`${name} is not a tracked file of arch/v3 or a part of ${BOOK}`];
  if (part.text.includes(REPLACEMENT)) return [`${name} holds U+FFFD or bytes that are not UTF-8, so its sha256 cannot be checked from the snapshot`];
  const right = sha256(part.text);
  return right === hash ? [] : [`${name} has another sha256 than the list says; its line is "${right}  ${name}"`];
};

const repeated = (names: readonly string[]): string[] => [...new Set(names.filter((name, index) => names.indexOf(name) !== index))];

/** Whether the lines of the book stand in the order of its parts (asked when nothing else is wrong: then both hold the same names). */
const bookInOrder = (listed: readonly string[], parts: readonly Part[]): boolean => {
  const ofBook = (names: readonly string[]): string => names.filter((name) => name.startsWith(`${BOOK}#`)).join(" ");
  return ofBook(listed) === ofBook(parts.map(({ name }) => name));
};

/** What is wrong with a list, given every part of the design files. */
const messagesOf = (list: string, parts: readonly Part[]): string[] => {
  const read = linesOf(list).flatMap(readLine);
  const entries = read.filter(isEntry);
  const listed = entries.map(({ name }) => name);
  const names = parts.map(({ name }) => name);
  const wrong = [
    ...(/[^\n]\n\n$/.test(list) ? ["the list ends with an empty line"] : []),
    ...read.flatMap((line) => (isEntry(line) ? judged(line, parts.find(({ name }) => name === line.name)) : [line])),
    ...repeated(listed).map((name) => `${name} is named twice`),
    ...repeated(names).map((name) => `arch/v3 has ${name} twice, so its line does not say which`),
    ...parts.filter(({ name }) => !listed.includes(name)).map(({ name, text }) => `${name} has no line in the list; its line is "${sha256(text)}  ${name}"`),
  ];
  return wrong.length > 0 || bookInOrder(listed, parts) ? wrong : [`the lines of ${BOOK} are not in the order of its parts`];
};

/**
 * The check `design-hash` (briefs ST-124, ST-135, ST-209): `arch/v3/design-files.sha256` holds, with an empty line between every two lines and none at the end, one
 * line `<64 hex digits>  <file name>` per tracked file directly under `arch/v3/`, and for the book one line per part instead (`interfaces.md#start`,
 * then `interfaces.md#<number>` for each section, in the order of the book), each with the sha256 of the file or of the part without its mark lines.
 * Anything else is a finding, and so are a text that holds U+FFFD (its bytes cannot be hashed from the text), no list while there is a design file,
 * and a tracked list whose text cannot be read. Reads nothing but the list and the files directly under `arch/v3/`.
 */
export const designHashFindings = (files: Snapshot, paths: readonly string[]): Finding[] => {
  const list = files[LIST];
  const report = (message: string): Finding => finding("design-hash", LIST, message);
  const fixed = designFiles(paths);
  if (list === undefined) {
    if (paths.includes(LIST)) return [report("the list is tracked and its text cannot be read")];
    return fixed.length === 0 ? [] : [report("there is no list, and arch/v3 has a tracked file")];
  }
  const unread = fixed.filter((name) => files[`${DIR}${name}`] === undefined).map((name) => `${name} is tracked and its text cannot be read`);
  return [...unread, ...messagesOf(list, fixed.flatMap((name) => partsOf(files, name)))].map(report);
};
