/** One thing found: the file it is in, the line (when it has one) and what is said of it. */
export interface Finding {
  readonly file: string;
  readonly line?: number;
  readonly text: string;
}

export const compareText = (a: string, b: string): number => {
  if (a === b) return 0;
  return a < b ? -1 : 1; // by code unit, never by locale
};

const lineOf = (finding: Finding): number => finding.line ?? 0;

/** The order of the findings: file, line (a number; a finding without a line first), text. */
export const compareFindings = (a: Finding, b: Finding): number =>
  compareText(a.file, b.file) || lineOf(a) - lineOf(b) || compareText(a.text, b.text);

/** The line that says a finding: where it is, then what it is. */
export const formatFinding = (finding: Finding): string =>
  `${finding.file}${finding.line === undefined ? "" : `:${finding.line}`}: ${finding.text}`;

/** The words of a verdict, one finding to a line and the last line the count (`promises: green` when there is none). */
export const verdictText = (findings: readonly Finding[]): string => {
  const lines = [...findings].sort(compareFindings).map(formatFinding);
  lines.push(findings.length === 0 ? "promises: green" : `promises: ${findings.length} finding(s)`);
  return `${lines.join("\n")}\n`;
};
