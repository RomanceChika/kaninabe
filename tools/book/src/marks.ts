import { readBook, type Book } from "../../shared/src/book-reader.ts";
import { IDENTIFIER } from "./source.ts";
import { Stop } from "./stop.ts";

/** One mark: the number of its section, the path of the entry that it names, and the names of its list, if it has one. */
export interface Mark {
  readonly section: number;
  readonly path: string;
  readonly names?: readonly string[];
}

export interface SectionText {
  readonly number: number;
  readonly tsBlocks: readonly string[];
}

export interface BookText {
  readonly sections: readonly SectionText[];
  readonly marks: readonly Mark[];
}

const NAME = `\`${IDENTIFIER}\``;
const MARK = new RegExp(`^Landed: \`([^\`]+)\`(?:: (${NAME}(?:, ${NAME})*))?$`);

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
  const [, path, list] = MARK.exec(line) ?? [];
  if (path === undefined) throw new Stop(`this line is not a mark: ${line}`);
  return list === undefined ? { section, path } : { section, path, names: list.split(", ").map((name) => name.slice(1, -1)) };
};

/** A mark stands inside a section: before the first one, a line is either no mark or a mark in the wrong place. */
const refuseBeforeSections = (line: string): never => {
  markOf(0, line);
  throw new Stop(`this mark stands before the first section: ${line}`);
};

const twice = <T>(all: readonly T[]): T | undefined => all.find((one, index) => all.indexOf(one) !== index);

/** Several marks of one path stand only in different sections, each with a list, and no name is listed twice for it. */
const refusePath = (path: string, marks: readonly Mark[]): void => {
  const wholeAmongSeveral = marks.length > 1 && marks.some((m) => m.names === undefined);
  if (wholeAmongSeveral || twice(marks.map((m) => m.section)) !== undefined) throw new Stop(`${path} is marked twice`);
  const name = twice(marks.flatMap((m) => m.names ?? []));
  if (name !== undefined) throw new Stop(`${path} lists ${name} twice`);
};

/** A number names one section, and the marks of each path can stand together. */
const refuseTwice = (sections: readonly SectionText[], marks: readonly Mark[]): void => {
  const number = twice(sections.map((s) => s.number));
  if (number !== undefined) throw new Stop(`two sections have the number ${number}`);
  for (const path of new Set(marks.map((m) => m.path))) refusePath(path, marks.filter((m) => m.path === path));
};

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
  refuseTwice(book.sections, marks);
  return { sections: book.sections, marks };
};
