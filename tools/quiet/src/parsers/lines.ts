import { linesOf } from "./text.ts";
import type { Parsed, ParserInput } from "./types.ts";

/** The whole capture is the one item: the output of a command that prints only what is wrong. */
export const parseLines = ({ capture }: ParserInput): Parsed => ({ green: true, summary: [], items: [{ head: "output", lines: linesOf(capture) }] });
