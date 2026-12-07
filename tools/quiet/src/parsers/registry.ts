import { parseLines } from "./lines.ts";
import { parseTail } from "./tail.ts";
import { parseTsc } from "./tsc.ts";
import type { Parser, ParserKind } from "./types.ts";
import { parseVitestJson } from "./vitest-json.ts";

/** The parser of each kind of 4.3. */
export const parsers: Readonly<Record<ParserKind, Parser>> = {
  "vitest-json": parseVitestJson,
  tsc: parseTsc,
  lines: parseLines,
  tail: parseTail,
};
