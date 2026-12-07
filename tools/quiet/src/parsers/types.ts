/** What a parser gets (brief ST-27, 4.3): the capture, the exit code (1 for a signal), the side file's text if any, the repository root. */
export interface ParserInput {
  readonly capture: string;
  readonly exitCode: number;
  readonly sideText?: string | undefined;
  readonly root: string;
}

export interface Item {
  readonly head: string;
  readonly lines: readonly string[];
}

export interface Parsed {
  readonly summary: readonly string[];
  readonly items: readonly Item[];
}

export type Parser = (input: ParserInput) => Parsed;

export type ParserKind = "vitest-json" | "tsc" | "lines" | "tail";
