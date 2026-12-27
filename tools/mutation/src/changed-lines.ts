import ts from "typescript";

const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm;

/** The line numbers of the new side of every hunk of `git diff -U0`. A line of the content starts with `+` or `-`, never with `@@`. */
export const changedLines = (diff: string): Set<number> =>
  new Set([...diff.matchAll(HUNK)].flatMap(([, start, count = "1"]) => Array.from({ length: Number(count) }, (_, i) => Number(start) + i)));

/** The line numbers that hold a part of a token: no empty line and no line that is only a comment. The parser decides, not the look of the line. */
export const codeLines = (source: string): Set<number> => {
  const file = ts.createSourceFile("source.ts", source, ts.ScriptTarget.Latest, true);
  const lines = new Set<number>();
  const lineAt = (position: number): number => file.getLineAndCharacterOfPosition(position).line + 1;
  const visit = (node: ts.Node): void => {
    if (ts.isJSDoc(node)) return;
    const children = node.getChildren(file);
    if (children.length > 0) {
      children.forEach(visit);
      return;
    }
    const [start, end] = [node.getStart(file), node.getEnd()];
    if (start < end) for (let line = lineAt(start); line <= lineAt(end); line += 1) lines.add(line);
  };
  visit(file);
  return lines;
};

/** The changed lines of code that no change of Stryker starts on. A range is not enough: the change that empties the body of a function would cover every line in it. */
export const untouchedLines = (source: string, diff: string, starts: Iterable<number>): number[] => {
  const code = codeLines(source);
  const touched = new Set(starts);
  return [...changedLines(diff)].filter((line) => code.has(line) && !touched.has(line));
};
