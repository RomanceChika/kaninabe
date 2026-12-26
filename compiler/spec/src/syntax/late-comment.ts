import { load } from "js-yaml";
import { ONE_WAY } from "./one-way.ts";

/** The first number that stands in no `#<number>-` of the content. */
function freeSalt(content: string): number {
  const taken = new Set(Array.from(content.matchAll(/#(\d+)-/gu), ([, digits]) => Number(digits)));
  let salt = 0;
  while (taken.has(salt)) salt += 1;
  return salt;
}

/**
 * The line (of the body, from 1) of the first `#` that begins a comment behind something else, or null. Every `#` gets a number, and the ones that
 * the YAML reader drops are comments: so the reader itself says what a comment is. `data` is what it read from the body.
 */
export function lateCommentLine(body: string, data: unknown): number | null {
  const mark = `#${String(freeSalt(JSON.stringify(data)))}-`;
  const late: { readonly number: number; readonly line: number }[] = [];
  let count = 0;
  const marked = body.split("\n").map((text, index) => {
    const isWhole = /^[ \t]*#/u.test(text);
    return text.replaceAll("#", () => {
      count += 1;
      if (!isWhole) late.push({ number: count, line: index + 1 });
      return `${mark}${String(count)};`;
    });
  });
  if (late.length === 0) return null;
  const kept = JSON.stringify(load(marked.join("\n"), ONE_WAY));
  const numbers = new Set(kept.split(mark).slice(1).map((rest) => Number.parseInt(rest, 10)));
  return late.find(({ number }) => !numbers.has(number))?.line ?? null;
}
