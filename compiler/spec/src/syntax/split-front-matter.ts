import { PROBLEMS, type Placed } from "./problem.ts";

/** `body` is null when the text has no front matter. Its first line is line 2 of the file. */
export type Split = { readonly body: string | null } | Placed;

const isDelimiter = (line: string): boolean => /^---[ \t]*\r?$/u.test(line);

export const lineAt = (text: string, position: number): number => text.slice(0, position).split("\n").length;

/** Cuts the lines between the opening and the closing line out of a document. The rest of the text is only asked whether it is made of whole characters. */
export function splitFrontMatter(source: string): Split {
  const half = source.search(/\p{Surrogate}/u);
  if (half !== -1) return { problem: PROBLEMS.brokenText, line: lineAt(source, half) };
  const text = source.startsWith("\uFEFF") ? source.slice(1) : source;
  const [first = "", ...rest] = text.split("\n");
  if (!first.startsWith("---") || first.startsWith("----")) return { body: null };
  if (!isDelimiter(first)) return { problem: PROBLEMS.openingLine, line: 1 };
  const closing = rest.findIndex(isDelimiter);
  if (closing === -1) return { problem: PROBLEMS.unclosed, line: 1 };
  return { body: rest.slice(0, closing).join("\n") };
}
