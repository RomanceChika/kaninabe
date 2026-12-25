import type { Rule } from "eslint";
import { REPORTING, problem } from "./report.ts";

const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SPLITTING_END = /-(parts|rest|misc|utils|helpers|common)$/;
const GATHERING = new Set(["utils", "helpers", "common", "misc"]);
/** The words that end in a digit and mean something. A word is added by a change of SPEC.md. */
const NUMBER_WORDS = new Set(["sha1", "sha256", "sha512", "utf8", "base64"]);

const nameOf = (file: string): string => file.slice(file.lastIndexOf("/") + 1);

const endsInNumber = (first: string): boolean => {
  const last = first.slice(first.lastIndexOf("-") + 1);
  return /\d$/.test(last) && !NUMBER_WORDS.has(last);
};

/** What is wrong with a file name, or undefined when nothing is. */
const wrongWith = (name: string): string | undefined => {
  const parts = name.split(".");
  const first = name.split(".", 1).join("");
  if (!parts.slice(0, -1).every((part) => KEBAB.test(part))) return "the name is not lowercase kebab-case";
  if (SPLITTING_END.test(first) || GATHERING.has(first)) return "the name ends in a word that only splits or gathers";
  if (endsInNumber(first)) return "the name ends in a number";
  return undefined;
};

export const fileName: Rule.RuleModule = {
  meta: { type: "problem", schema: [], ...REPORTING },
  create: (context) => ({
    Program: (node) => {
      const name = nameOf(context.filename);
      const wrong = wrongWith(name);
      if (wrong !== undefined) context.report({ node, ...problem(`${name}: ${wrong}`) });
    },
  }),
};
