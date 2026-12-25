import type { Finding } from "./finding.ts";
import type { Io } from "./main.ts";
import { isCanonicalPath } from "./path-form.ts";

const OPEN = /\[legacy:/g;
const NOTE = /^\[legacy: ([^\]]*)\]/;

const isHolder = (name: string): boolean => name.split("/").pop() === "SPEC.md" || name.endsWith(".test.ts");

/** What is wrong with the note that starts at `start` of the line, or undefined when it is well formed and points to a path of the tree. Every place is read, in a string or a code span too. */
const problemOf = (io: Io, tree: string, text: string, start: number): string | undefined => {
  const note = NOTE.exec(text.slice(start));
  if (note === null) return `the text at column ${start + 1} opens a note and is not a well-formed one (the colon is followed by a space, a path and a closing bracket)`;
  const [, path = ""] = note;
  return isCanonicalPath(path) && io.has(tree, path) ? undefined : `the note ${note[0]} does not point to a path of the tree`;
};

/** The notes of a `SPEC.md` or a `*.test.ts` that are malformed, or whose path is not allowed or not in the tree. */
export const noteFindings = (io: Io, tree: string): Finding[] =>
  io
    .files(tree)
    .filter(isHolder)
    .flatMap((name) =>
      io
        .read(`${tree}/${name}`)
        .split("\n")
        .flatMap((text, index) =>
          [...text.matchAll(OPEN)].flatMap((found) => {
            const problem = problemOf(io, tree, text, found.index);
            return problem === undefined ? [] : [{ file: name, line: index + 1, text: problem }];
          }),
        ),
    );
