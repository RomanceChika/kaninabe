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

/** An oversized object is other and its bytes are never requested. */
export const objectFactsOf = (sys: Sys, sha: string, parents: readonly string[], git = gitReader(sys)): ObjectFacts => {
  if (required(git.commitObjectSize(sha)) > MOST_OBJECT) return OTHER;
  const bytes = required(git.commitObjectBytes(sha));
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
    parentLines.every((line, i) => line === wanted[i]) &&
    author !== undefined &&
    committer !== undefined &&
    signatureOnly(header.slice(3 + wanted.length)) &&
    bytesOf(message) <= MOST_MESSAGE;
  if (!fits) return OTHER;
  const keys = keysOf(message);
  return keys.length > MOST_KEYS ? OTHER : { form: "plain", author, committer, keys };
};
