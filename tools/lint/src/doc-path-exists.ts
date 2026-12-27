import type { Rule } from "eslint";
import { problem } from "./report.ts";

const TOKEN = /(?<![A-Za-z0-9_./@-])(?:docs|compiler|packages|tools|arch|conformance)\/(?:[A-Za-z0-9_./-]|[^\p{ASCII}\s])*/gu;
const URL_TEXT = /https?:\/\/\S+/g;
const SENTENCE_END = /(?:[.,;:)]|(?!\p{ASCII})\p{P})+$/u;
const NOWHERE = { start: { line: 1, column: 0 }, end: { line: 1, column: 0 } };

/** A path is there when the tree has the file, or has a file below the folder. */
const exists = (path: string, tree: readonly string[]): boolean => tree.some((file) => file === path || file.startsWith(`${path}/`));

export const docPathExists: Rule.RuleModule = {
  meta: {
    type: "problem",
    schema: [{ type: "object", properties: { tree: { type: "array", items: { type: "string" } } }, required: ["tree"], additionalProperties: false }],
    messages: { problem: "{{text}}" },
  },
  create: (context) => {
    const [{ tree }] = context.options;
    return {
      Program: () => {
        for (const comment of context.sourceCode.getAllComments()) {
          const text = comment.value.replace(URL_TEXT, " ");
          for (const token of text.match(TOKEN) ?? []) {
            const path = token.replace(SENTENCE_END, "").replace(/\/$/, "");
            if (!exists(path, tree)) context.report({ loc: { ...NOWHERE, ...comment.loc }, ...problem(`${path}: the path of a comment is not in the tree`) });
          }
        }
      },
    };
  },
};
