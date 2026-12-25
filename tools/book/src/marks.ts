import { readBook, type Book } from "../../shared/src/book-reader.ts";
import { Stop } from "./stop.ts";

/** One mark: the number of its section and the path of the entry that it names. */
export interface Mark {
  readonly section: number;
  readonly path: string;
}

export interface SectionText {
  readonly number: number;
  readonly tsBlocks: readonly string[];
}

export interface BookText {
  readonly sections: readonly SectionText[];
  readonly marks: readonly Mark[];
}

const MARK = /^Landed: `([^`]+)`$/;

/** The lines that are not in a fence, read as the book reader reads fences. */
const outsideFences = (lines: readonly string[]): string[] => {
  let fenced = false;
  return lines.filter((line) => {
    if (fenced) {
      fenced = line !== "```";
      return false;
    }
    fenced = line.startsWith("```");
    return !fenced;
  });
};

const landedLines = (lines: readonly string[]): string[] => outsideFences(lines).filter((line) => line.startsWith("Landed:"));

const markOf = (section: number, line: string): Mark => {
  const path = MARK.exec(line)?.[1];
  if (path === undefined) throw new Stop(`this line is not a mark: ${line}`);
  return { section, path };
};

/** A mark stands inside a section: before the first one, a line is either no mark or a mark in the wrong place. */
const refuseBeforeSections = (line: string): never => {
  markOf(0, line);
  throw new Stop(`this mark stands before the first section: ${line}`);
};

const checkMarks = (marks: readonly Mark[]): void => {
  const seen = new Set<string>();
  for (const { path } of marks) {
    if (seen.has(path)) throw new Stop(`${path} is marked twice`);
    seen.add(path);
  }
};

/** One section for each number: the blocks of two headings with the same number stand together, so none is dropped. */
const byNumber = (sections: readonly SectionText[]): SectionText[] =>
  [...new Set(sections.map((s) => s.number))].map((number) => ({ number, tsBlocks: sections.filter((s) => s.number === number).flatMap((s) => s.tsBlocks) }));

const readOrStop = (text: string): Book => {
  try {
    return readBook(text);
  } catch (error) {
    throw new Stop(`the book is malformed: ${String(error)}`);
  }
};

/** The sections and the marks of the text of a book. */
export const readBookText = (text: string): BookText => {
  const book = readOrStop(text);
  landedLines(book.preamble).forEach(refuseBeforeSections);
  const marks = book.sections.flatMap((s) => landedLines(s.lines).map((line) => markOf(s.number, line)));
  checkMarks(marks);
  return { sections: byNumber(book.sections), marks };
};
