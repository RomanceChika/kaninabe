import { stop } from "../load-facts.ts";
import { countOf, gitOk } from "./git.ts";
import { REASONS } from "./reasons.ts";
import type { Sys } from "./sys.ts";

/** The plain facts of one commit object (brief ST-33, 4.3): its form, who made it, and the keys that open lines of its message. */
export interface ObjectFacts {
  readonly form: "plain" | "other";
  readonly author: { readonly name: string; readonly email: string };
  readonly committer: { readonly name: string; readonly email: string };
  readonly keys: readonly string[];
}

const MOST_OBJECT = 256 * 1024;
const MOST_MESSAGE = 64 * 1024;
const MOST_NAME = 256;
const MOST_KEYS = 200;
const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const TREE = /^tree [0-9a-f]{40}$/;
const PARENT = /^parent ([0-9a-f]{40})$/;
const PERSON = /^(author|committer) ([^<>\n]*) <([^<>\n]*)> [0-9]+ [+-][0-9]{4}$/;
const KEY = /^([A-Za-z][A-Za-z0-9-]{0,63})[ \t]*:/;
const NOBODY = { name: "", email: "" } as const;
const OTHER: ObjectFacts = { form: "other", author: NOBODY, committer: NOBODY, keys: [] };
const bytesOf = (text: string): number => Buffer.byteLength(text, "utf8");

/** The name and the address of an `author` or `committer` line, or undefined when the line is not in the form or a string is too long. */
const personOf = (line: string | undefined, word: "author" | "committer"): ObjectFacts["author"] | undefined => {
  const found = line === undefined ? null : PERSON.exec(line);
  if (found === null || found[1] !== word) return undefined;
  const [name, email] = [found[2] as string, found[3] as string];
  return bytesOf(name) <= MOST_NAME && bytesOf(email) <= MOST_NAME ? { name, email } : undefined;
};

/** The keys of a message: the part before the spaces, tabs and colon of each line that opens with one, in lower case, each once, sorted by code unit. */
const keysOf = (message: string): string[] =>
  [...new Set(message.split("\n").flatMap((line) => KEY.exec(line)?.[1]?.toLowerCase() ?? []))].sort();

/** Whether the lines after the committer line are none, or one `gpgsig` line followed by lines that each start with one space. */
const signatureOnly = (rest: readonly string[]): boolean =>
  rest.length === 0 || ((rest[0] as string).startsWith("gpgsig ") && rest.slice(1).every((line) => line.startsWith(" ")));

/**
 * The facts of the commit `sha`, whose parents the history gave: `cat-file -s` first (an object above the limit is `other` and its bytes are not asked
 * for), then `cat-file commit`. A call that fails, or a size that is not a count, or an object that prints nothing stops the run; an odd object is `other`.
 */
export const objectFactsOf = (sys: Sys, sha: string, parents: readonly string[]): ObjectFacts => {
  if (countOf(sys, ["cat-file", "-s", sha]) > MOST_OBJECT) return OTHER;
  const bytes = gitOk(sys, ["cat-file", "commit", sha]);
  if (bytes.length === 0) return stop(REASONS.gitRead);
  if (bytes.includes(0)) return OTHER;
  let text: string;
  try {
    text = UTF8.decode(bytes);
  } catch {
    return OTHER;
  }
  const split = text.indexOf("\n\n");
  if (split < 0) return OTHER;
  const header = text.slice(0, split).split("\n");
  const message = text.slice(split + 2);
  const wanted = parents.map((parent) => `parent ${parent}`);
  const parentLines = header.slice(1, 1 + wanted.length);
  const author = personOf(header[1 + wanted.length], "author");
  const committer = personOf(header[2 + wanted.length], "committer");
  const fits =
    TREE.test(header[0] as string) &&
    parentLines.length === wanted.length &&
    parentLines.every((line, i) => PARENT.test(line) && line === wanted[i]) &&
    author !== undefined &&
    committer !== undefined &&
    signatureOnly(header.slice(3 + wanted.length)) &&
    bytesOf(message) <= MOST_MESSAGE;
  if (!fits) return OTHER;
  const keys = keysOf(message);
  return keys.length > MOST_KEYS ? OTHER : { form: "plain", author, committer, keys };
};
