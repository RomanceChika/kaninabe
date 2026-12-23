import { isDeepStrictEqual } from "node:util";
import { readBook } from "../../../shared/src/book-reader.ts";
import type { Book, Section } from "../../../shared/src/book-reader.ts";
import { BOOK } from "../book-rule.ts";
import { stop } from "../load-facts.ts";
import { blobBytes, entryAt, versionOfEntry } from "./facts.ts";
import type { Entry } from "../git-read/parse.ts";
import { REASONS } from "./reasons.ts";
import type { GitRead } from "../git-read/reader.ts";

const MOST_BOOK_BYTES = 8 * 1024 * 1024;
const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

const sameEntry = (a: Entry | null, b: Entry | null): boolean =>
  a === null || b === null ? a === b : a.mode === b.mode && a.type === b.type && a.object === b.object;

/** The book of an entry when it is readable: a blob of at most 8 MiB, valid UTF-8, accepted by the reader. A failure of git is not "unreadable". */
const readable = (git: GitRead, entry: Entry | null): Book | undefined => {
  const version = entry === null ? null : versionOfEntry(git, entry, MOST_BOOK_BYTES);
  if (version === null || typeof version === "string") return undefined;
  const bytes = blobBytes(git, version.object);
  try {
    return readBook(UTF8.decode(bytes));
  } catch {
    return undefined;
  }
};

const unit = (section: Section): { heading: string; lines: readonly string[] } => ({ heading: section.heading, lines: section.lines });

/** For each number, the ordered list of the sections that carry it. */
const byNumber = (book: Book): Map<number, unknown[]> => {
  const found = new Map<number, unknown[]>();
  for (const section of book.sections) {
    const list = found.get(section.number) ?? [];
    list.push(unit(section));
    found.set(section.number, list);
  }
  return found;
};

/** The sections that differ between two readable books (brief S0-2b3b, 4.3 point 3); -1 stands for the structure and the text before the first section. */
const sectionsDiffering = (before: Book, after: Book): number[] => {
  const was = before.sections.map((section) => section.number);
  const now = after.sections.map((section) => section.number);
  const repeated = new Set(was).size !== was.length || new Set(now).size !== now.length;
  const structure = repeated || !isDeepStrictEqual(was, now) || !isDeepStrictEqual(before.preamble, after.preamble);
  const [old, next] = [byNumber(before), byNumber(after)];
  const changed = [...new Set([...old.keys(), ...next.keys()])].filter((n) => !isDeepStrictEqual(old.get(n), next.get(n)));
  return [...(structure ? [-1] : []), ...changed.sort((a, b) => a - b)];
};

/** The sections of the book that a PR changes, when the book is among its paths (brief S0-2b3b, 4.3). */
export const bookSections = (git: GitRead, shas: { base: string; mergeBase: string; head: string }): number[] => {
  const fork = entryAt(git, shas.mergeBase, BOOK);
  if (!sameEntry(fork, entryAt(git, shas.base, BOOK)) || fork === null) return [-1];
  const before = readable(git, fork) ?? stop(REASONS.bookBase);
  const after = readable(git, entryAt(git, shas.head, BOOK));
  return after === undefined ? [-1] : sectionsDiffering(before, after);
};
