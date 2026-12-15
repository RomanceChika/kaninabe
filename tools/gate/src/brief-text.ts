export interface BriefLine {
  readonly number: number;
  readonly text: string;
}

const briefWhitespace = /[\s\u0085]/.source;
const trailingWhitespace = new RegExp(briefWhitespace + "$");
const fenceAtStart = new RegExp("^" + briefWhitespace + "*(?:```|~~~)");

/** Rule 1 of brief-writing.md. Return the first unreadable line number or the nonempty lines, with their original numbers. */
export const briefLines = (text: string): BriefLine[] | number => {
  if (text === "") return 1;
  const lines: BriefLine[] = [];
  for (const [index, raw] of text.split("\n").entries()) {
    const line = raw.replace(/(?<![ \t])[ \t]+$/, "");
    if (line.includes("\r") || trailingWhitespace.test(line) || fenceAtStart.test(line)) return index + 1;
    if (line) lines.push({ number: index + 1, text: line });
  }
  return lines;
};

export const wholeFileBroken = (text: string): boolean => typeof briefLines(text) === "number";
