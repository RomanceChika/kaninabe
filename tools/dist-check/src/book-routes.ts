import { sectionNumbered } from "../../shared/src/book-reader.ts";
import type { Book } from "../../shared/src/book-reader.ts";
import { label } from "./judge.ts";
import type { Route } from "./judge.ts";
import { Stop } from "./stop.ts";

/** The section of the book that holds the route table (`arch/v3/interfaces.md`, section 26). */
const SECTION = 26;
const HEADER = ["command", "target", "since", "row"];

const cellsOf = (line: string): string[] =>
  line
    .replace(/^\|/, "")
    .replace(/\|\s*$/, "")
    .split("|")
    .map((cell) => cell.trim().replace(/^`(.*)`$/, "$1"));

/** A row of the table of the book; it stops when the row cannot be read. */
const rowOf = (line: string): Route => {
  const cells = cellsOf(line);
  if (cells.length !== 4) throw new Stop(`the row "${line}" does not have 4 cells`);
  const [command = "", target = "", since = "", row = ""] = cells; // 4 cells, as checked
  if (!/^\d+$/.test(since)) throw new Stop(`the row "${line}" has a stage that is not a whole number`);
  return { command, target, since: Number(since), row };
};

const isSeparator = (line: string): boolean => /^\|[\s:|-]*\|?$/.test(line);

/** The rows of the route table of section 26 (the table whose header is command, target, since, row). It stops when the book has no such table or a row of it cannot be read. */
export const readRoutes = (book: Book): Route[] => {
  const section = sectionNumbered(book, SECTION);
  if (section === undefined) throw new Stop(`the book has no section ${SECTION}`);
  const table = section.tables.find((lines) => lines[0] !== undefined && cellsOf(lines[0]).join() === HEADER.join());
  if (table === undefined) throw new Stop(`section ${SECTION} of the book has no route table (header: ${HEADER.join(", ")})`);
  return table.slice(1).filter((line) => !isSeparator(line)).map(rowOf);
};

const sameRow = (a: Route, b: Route): boolean => a.target === b.target && a.since === b.since && a.row === b.row;

const rowFindings = (route: Route, written: readonly Route[]): string[] => {
  const [first] = written;
  if (first === undefined) return [`the book has no row for ${label(route)}`];
  if (written.length > 1) return [`the book has ${written.length} rows for ${label(route)}`];
  return sameRow(route, first) ? [] : [`the book row of ${label(route)} differs: it says target ${first.target}, since ${first.since}, row ${first.row}`];
};

/** Each difference between the rows of the file of routes that was given (the form of `gate.routes`; the real `gate.routes` is compared with the book by a unit test) and the rows of the book. The findings say `gate.routes` for the given file. */
export const bookFindings = (routes: readonly Route[], rows: readonly Route[]): string[] => {
  const known = new Set(routes.map((r) => r.command));
  return [
    ...routes.flatMap((route) => rowFindings(route, rows.filter((r) => r.command === route.command))),
    ...rows.filter((r) => !known.has(r.command)).map((r) => `the book has a row for route ${r.command}, which gate.routes does not have`),
  ];
};
