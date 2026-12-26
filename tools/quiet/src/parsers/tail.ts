import { tailItem } from "./text.ts";
import type { Parsed, ParserInput } from "./types.ts";

/** The end of the capture is the one item: the output of a command whose lines this tool does not know. */
export const parseTail = ({ capture }: ParserInput): Parsed => ({ green: true, summary: [], items: [tailItem("last lines", capture)] });
