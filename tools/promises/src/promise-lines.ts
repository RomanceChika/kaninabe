import type { Finding } from "./finding.ts";
import type { Module } from "./modules.ts";

/** A promise of a module: its id, and where it is written. */
export interface Promised {
  readonly id: string;
  readonly module: Module;
  readonly file: string;
  readonly line: number;
}

const ITEM = /^- ([^\s:]+): /;
const PROMISE_LIKE = /^[A-Za-z]+[0-9]*[-_]?[0-9]+[A-Za-z]*$/;
const K5 = /^[A-Z]{2}-[0-9]{3}$/;

const MARK = /^(?:[-*+]|[0-9]+[.)])[ \t]+/;
const OPEN = /^[*_`]+/;
const WORD = /^[A-Za-z]+[0-9]*[-_][0-9]+[A-Za-z]*/;
const SEPARATOR = /^[:：]/;
const TERMINATOR = [/^[ \t]*\r?$/, SEPARATOR, /^[.)](?=[ \t]|\r?$)/, /^[ \t]+[-—–:]/];
const ends = (rest: string): boolean => TERMINATOR.some((form) => form.test(rest));

/** Whether the runs `closing` (the opening runs, in the reverse order) close from the start of `text`, with one `:` allowed after `inside` of them; then what is left. */
const closed = (text: string, closing: string, inside: number): string | undefined => {
  let rest = text;
  for (let done = 0; done <= closing.length; done += 1) {
    if (done === inside && inside < closing.length) {
      if (!SEPARATOR.test(rest)) return undefined;
      rest = rest.slice(1);
    }
    const next = closing[done];
    if (next === undefined) break;
    if (!rest.startsWith(next)) return undefined;
    rest = rest.slice(1);
  }
  return rest;
};

/** The first word of a list item that looks like a promise (a list mark, a word of the form of an id, and a separator), or `undefined`. */
const lookedLikeWord = (line: string): string | undefined => {
  const unmarked = line.replace(/^\ufeff/, "").replace(/^[ \t]+/, "");
  const mark = MARK.exec(unmarked);
  if (mark === null) return undefined;
  const afterMark = unmarked.slice(mark[0].length);
  const afterOpening = afterMark.replace(OPEN, "");
  const opening = afterMark.slice(0, afterMark.length - afterOpening.length);
  const word = WORD.exec(afterOpening);
  if (word === null) return undefined;
  const afterWord = afterOpening.slice(word[0].length);
  if (opening === "") return ends(afterWord) ? word[0] : undefined;
  const closing = [...opening].reverse().join("");
  const spots = [...Array.from({ length: closing.length }, (_, inside) => inside), Number.POSITIVE_INFINITY];
  return spots.some((inside) => {
    const rest = closed(afterWord, closing, inside);
    return rest !== undefined && (inside < closing.length || ends(rest));
  })
    ? word[0]
    : undefined;
};

/**
 * The promises of a `SPEC.md`, and a finding for each list item that looks like a promise and is not exactly `- <K5>: `
 * (the earlier rule: a token of the form of an id after `- `, and the rule of `lookedLikeWord`; a line is one finding).
 */
export const promisesOf = (module: Module, file: string, text: string): { readonly promises: Promised[]; readonly findings: Finding[] } => {
  const promises: Promised[] = [];
  const findings: Finding[] = [];
  text.split("\n").forEach((line, index) => {
    const [, id = ""] = ITEM.exec(line) ?? [];
    if (PROMISE_LIKE.test(id)) {
      if (K5.test(id)) promises.push({ id, module, file, line: index + 1 });
      else findings.push({ file, line: index + 1, text: `the id ${id} of a promise of module ${module.name} is not of the form of K5` });
      return;
    }
    const word = lookedLikeWord(line);
    if (word !== undefined) findings.push({ file, line: index + 1, text: `the list item that starts with ${word} in module ${module.name} looks like a promise and is not in the form \`- <id>: \` of K5` });
  });
  return { promises, findings };
};

/** A finding for each use of an id after its first, in one `SPEC.md` or in two modules. */
export const repeatFindings = (promises: readonly Promised[]): Finding[] => {
  const first = new Map<string, Promised>();
  return promises.flatMap((promise) => {
    const earlier = first.get(promise.id);
    if (earlier === undefined) {
      first.set(promise.id, promise);
      return [];
    }
    return [{ file: promise.file, line: promise.line, text: `the id ${promise.id} of module ${promise.module.name} is used twice (first in ${earlier.file}:${earlier.line})` }];
  });
};
