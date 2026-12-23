/** A case id: letters, digits, `-` and `_`. Any other character can delimit an id in the output, so no id contains one. */
const ID = /^[A-Za-z0-9_-]+$/;

/** One line of a list that breaks the form, and what is wrong with it. The text of the line is never kept. */
export interface Problem {
  readonly line: number;
  readonly what: string;
}

/**
 * Reads a list: one id per line, each line ended by a newline (the last may lack it). Nothing is trimmed or skipped, so an empty
 * file, an empty line, a space, a carriage return, a character outside the id form and a repeated id are all problems, wherever they are.
 */
export const readList = (text: string): { readonly ids: readonly string[]; readonly problems: readonly Problem[] } => {
  const lines = (text.endsWith("\n") ? text.slice(0, -1) : text).split("\n");
  const first = new Map<string, number>();
  const problems: Problem[] = [];
  lines.forEach((line, index) => {
    const number = index + 1;
    const earlier = first.get(line);
    if (line === "") problems.push({ line: number, what: "empty line" });
    else if (!ID.test(line)) problems.push({ line: number, what: "not an id" });
    else if (earlier !== undefined) problems.push({ line: number, what: `repeats line ${earlier}` });
    else first.set(line, number);
  });
  return { ids: [...first.keys()], problems };
};

/** The ids of `from` that `other` lacks, in sorted order. */
export const absent = (from: readonly string[], other: readonly string[]): string[] => {
  const present = new Set(other);
  return from.filter((id) => !present.has(id)).sort();
};
