import { gitReader } from "../git-read/reader.ts";
import { required } from "./read.ts";
import { UTF8 } from "./git.ts";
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
const TREE = /^tree [0-9a-f]{40}$/;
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

/** The text of the bytes of a commit object, or undefined when they hold a NUL byte or are not UTF-8. */
const textOf = (bytes: Buffer): string | undefined => {
  if (bytes.includes(0)) return undefined;
  try {
    return UTF8.decode(bytes);
  } catch {
    return undefined;
  }
};

/** The author and the committer of a header made of the tree line, one line for each parent, the two person lines and a signature at most; undefined when it is made of anything else. */
const peopleOf = (header: readonly string[], parents: readonly string[]): { author: ObjectFacts["author"]; committer: ObjectFacts["committer"] } | undefined => {
  const wanted = parents.map((parent) => `parent ${parent}`);
  const parentLines = header.slice(1, 1 + wanted.length);
  const author = personOf(header[1 + wanted.length], "author");
  const committer = personOf(header[2 + wanted.length], "committer");
  const fits =
    TREE.test(header[0] as string) &&
    parentLines.length === wanted.length &&
    parentLines.every((line, i) => line === wanted[i]) &&
    signatureOnly(header.slice(3 + wanted.length));
  return fits && author !== undefined && committer !== undefined ? { author, committer } : undefined;
};

/** An oversized object is other and its bytes are never requested. */
export const objectFactsOf = (sys: Sys, sha: string, parents: readonly string[], git = gitReader(sys)): ObjectFacts => {
  if (required(git.commitObjectSize(sha)) > MOST_OBJECT) return OTHER;
  const text = textOf(required(git.commitObjectBytes(sha)));
  const split = text === undefined ? -1 : text.indexOf("\n\n");
  if (text === undefined || split < 0) return OTHER;
  const message = text.slice(split + 2);
  const people = peopleOf(text.slice(0, split).split("\n"), parents);
  if (people === undefined || bytesOf(message) > MOST_MESSAGE) return OTHER;
  const keys = keysOf(message);
  return keys.length > MOST_KEYS ? OTHER : { form: "plain", ...people, keys };
};
