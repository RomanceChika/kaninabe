import type { Item } from "./types.ts";

/** The lines of a text; the line feed that ends the last line does not start another. */
export const linesOf = (text: string): string[] => (text === "" ? [] : text.replace(/\n$/, "").split("\n"));

/** The last 30 lines of a capture, the size of every fallback item of 4.3. */
export const lastLines = (text: string): string[] => linesOf(text).slice(-30);

/** The item that shows the end of the capture, for a run that failed with nothing more specific to show. */
export const tailItem = (head: string, capture: string): Item => ({ head, lines: lastLines(capture) });
