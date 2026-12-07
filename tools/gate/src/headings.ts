import type { Book } from "../../shared/src/book-reader.ts";

/** The heading text of each numbered section of the book (what the heading rule of a contract or module PR reads). */
export const headingsOf = (book: Book): ReadonlyMap<number, string> => new Map(book.sections.map((s) => [s.number, s.heading]));
