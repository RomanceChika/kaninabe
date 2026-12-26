import type { Rule } from "eslint";
import type { Node } from "estree";
import { REPORTING, problem } from "../report.ts";
import { isIn, SQL_FOLDER } from "./place.ts";

const TEXT = `${SQL_FOLDER}text.ts`;
const STATEMENTS = `${SQL_FOLDER}statement.ts`;
const FORMS = [STATEMENTS, `${SQL_FOLDER}catalog.ts`];
const PIECE = /^\s*(?:create|alter|drop|grant|revoke|truncate|lock|do|call|comment|copy|set|with)\s|\b(?:select|insert|update|delete|merge|values|returning|union|perform)\b/i;
const WHOLE = /^\s*(?:select|insert|update|delete|merge|values|create|alter|drop|grant|revoke|truncate|lock|set|do|call|begin|comment|copy|with)\s+\S/i;
/** `execute` as a statement, and not as the word of a right (`grant execute on`, `'execute'`) or of a trigger (`execute function`). */
const EXECUTE = /\bexecute\b(?!\s+(?:function|on|to)\b)(?!(?<='execute)')/gi;
const SWEEP = /^execute pg_catalog\.format\('((?:[^'%]|%[IL])*)', pg_catalog\.current_database\(\)\);/i;
const GAP = "\u0000";

interface Made { readonly node: Node; readonly pieces: readonly string[]; readonly isTagged: boolean }

/** Every text of a file of the folder: a string, or the parts of a template between its gaps. */
const onTexts = (read: (made: Made) => void): Rule.RuleListener => ({
  Literal: (node) => {
    if (typeof node.value === "string") read({ node, pieces: [node.value], isTagged: false });
  },
  TemplateLiteral: (node) => read({ node, pieces: node.quasis.map((quasi) => quasi.value.cooked ?? quasi.value.raw), isTagged: node.parent.type === "TaggedTemplateExpression" }),
});

/** The words of a statement stand only in the two files that have one function for each form. */
export const sqlOutside: Rule.RuleModule = {
  meta: { type: "problem", schema: [], ...REPORTING },
  create: (context) => {
    if (!isIn(context.filename, SQL_FOLDER) || isIn(context.filename, TEXT)) return {};
    const isForms = FORMS.some((file) => isIn(context.filename, file));
    return onTexts(({ node, pieces, isTagged }) => {
      const isRed = isTagged ? !isForms && pieces.some((piece) => PIECE.test(piece)) : WHOLE.test(pieces.join(GAP));
      if (isRed) context.report({ node, ...problem("the words of a statement: only `statement.ts` and `catalog.ts` write them, in a tagged template") });
    });
  },
};

/** `execute` stands once, in the sweep of `statement.ts`, and its text comes from `format` with `%I` and `%L`. */
export const dynamicSql: Rule.RuleModule = {
  meta: { type: "problem", schema: [], ...REPORTING },
  create: (context) => {
    if (!isIn(context.filename, SQL_FOLDER)) return {};
    let sweeps = isIn(context.filename, STATEMENTS) ? 1 : 0;
    return onTexts(({ node, pieces, isTagged }) => {
      const text = pieces.join(GAP);
      if (!isTagged && text === "execute") return;
      for (const { index } of text.matchAll(EXECUTE)) {
        const isSweep = sweeps > 0 && SWEEP.exec(text.slice(index))?.[1]?.includes(GAP) === false;
        if (isSweep) sweeps -= 1;
        else context.report({ node, ...problem("`execute` runs a text that is made at run time: only the one sweep of `statement.ts` does") });
      }
    });
  },
};
