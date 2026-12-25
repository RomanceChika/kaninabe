import type { Rule, SourceCode } from "eslint";
import { REPORTING, problem } from "./report.ts";

type Comment = ReturnType<SourceCode["getAllComments"]>[number];
type Place = { start: { line: number; column: number }; end: { line: number; column: number } };
/** A stretch of comment lines: where it starts, how many lines it has, and the line it ends on. */
type Stretch = { at: Place; lines: number; last: number };

const MARKERS: readonly RegExp[] = [
  /\b\d{4}-\d{2}-\d{2}(?!\d)/,
  /\bPR \d+/,
  /#\d+/,
  /\b(previously|formerly|used to|no longer|todo|fixme|hack)\b/i,
  /eslint-disable|@ts-ignore|(?:istanbul|[cv]8|node:coverage)\s+ignore|prettier-ignore|biome-ignore|jscpd:ignore/,
  /@ts-nocheck/i,
];
const EXPECTED_ERROR = /@ts-expect-error/;
const TYPE_CONTROL = /\.type-control\./;
const LONGEST_BLOCK = 10;
const NOWHERE: Place = { start: { line: 1, column: 0 }, end: { line: 1, column: 0 } };

/** Every parser gives a comment a place. The spread keeps the type honest without a branch. */
const placeOf = (comment: Comment): Place => ({ ...NOWHERE, ...comment.loc });

const stretchOf = (comment: Comment): Stretch => {
  const at = placeOf(comment);
  return { at, lines: at.end.line - at.start.line + 1, last: at.end.line };
};

/** The `//` comments that stand alone on their line, joined into stretches of consecutive lines. */
const runsOf = (comments: readonly Comment[], source: SourceCode): Stretch[] => {
  const own = comments.filter((comment) => comment.type === "Line" && String(source.lines[placeOf(comment).start.line - 1]).trim().startsWith("//"));
  const runs: Stretch[] = [];
  for (const comment of own) {
    const next = stretchOf(comment);
    const run = runs.at(-1);
    if (run !== undefined && run.last + 1 === next.at.start.line) {
      run.lines += 1;
      run.last = next.last;
    } else runs.push(next);
  }
  return runs;
};

export const noHistoryComment: Rule.RuleModule = {
  meta: { type: "problem", schema: [], ...REPORTING },
  create: (context) => ({
    Program: () => {
      const comments = context.sourceCode.getAllComments();
      const markers = TYPE_CONTROL.test(context.filename.slice(context.filename.lastIndexOf("/") + 1)) ? MARKERS : [...MARKERS, EXPECTED_ERROR];
      for (const comment of comments) {
        for (const marker of markers) {
          const found = marker.exec(comment.value);
          if (found !== null) context.report({ loc: placeOf(comment), ...problem(`${found[0]}: a mark of history or a directive that silences a tool`) });
        }
      }
      const blocks = [...comments.filter((comment) => comment.type === "Block").map(stretchOf), ...runsOf(comments, context.sourceCode)];
      for (const block of blocks.filter(({ lines }) => lines > LONGEST_BLOCK)) {
        context.report({ loc: block.at, ...problem(`a block of ${block.lines} comment lines is above ${LONGEST_BLOCK}`) });
      }
    },
  }),
};
