import { isBlock } from "../../shared/src/bindings.ts";
import type { Bindings } from "../../shared/src/bindings.ts";

/** One name and one address, as a commit object holds them. */
interface Who {
  readonly name: string;
  readonly email: string;
}

/** The identity that the commits of a PR must carry (the block `identity` of `bindings.yaml`, brief ST-33, 4.1). */
export interface Identity {
  readonly author: Who;
  readonly committer: Who;
  readonly refusedKeys: readonly string[];
}

const KEY = "identity";
const KEYS = ["author_name", "author_email", "committer_name", "committer_email", "refused_keys"];
const MOST_BYTES = 256;
const REFUSED = /^[a-z][a-z0-9-]{0,63}$/;
// Control characters, U+007F, U+FFFD, `<` and `>` anywhere; a space or one of `, : ; " ' \` at either end.
const FORBIDDEN = /[\u0000-\u001f\u007f\ufffd<>]/;
const AT_END = /^[ ,:;"'\\]|[ ,:;"'\\]$/;

const fits = (value: unknown): value is string =>
  typeof value === "string" && value !== "" && Buffer.byteLength(value, "utf8") <= MOST_BYTES && !FORBIDDEN.test(value) && !AT_END.test(value);

/** Whether the keys of the block are exactly the five keys. */
const sameKeys = (keys: readonly string[]): boolean => keys.length === KEYS.length && KEYS.every((key) => keys.includes(key));

/** Whether the refused keys are a non-empty list of distinct, well formed keys. */
const refusedFits = (list: unknown): list is readonly string[] =>
  Array.isArray(list) && list.length > 0 && list.every((item) => typeof item === "string" && REFUSED.test(item)) && new Set(list).size === list.length;

/** The author and the committer of the four strings, in the order of the keys. */
const peopleOf = (strings: readonly string[]): Pick<Identity, "author" | "committer"> => {
  const [authorName = "", authorEmail = "", committerName = "", committerEmail = ""] = strings;
  return { author: { name: authorName, email: authorEmail }, committer: { name: committerName, email: committerEmail } };
};

/**
 * The block `identity` of the bindings (brief ST-33, 4.2): `"absent"` when there is no such key, `"malformed"` when the key is there and the
 * block is not well formed, otherwise its values. Throws nothing and prints nothing.
 */
export const identityOf = (bindings: Bindings): Identity | "absent" | "malformed" => {
  if (!(KEY in bindings)) return "absent";
  const block = bindings[KEY];
  if (block === undefined || !isBlock(block)) return "malformed";
  const list = block["refused_keys"];
  const strings = KEYS.slice(0, 4).map((key) => block[key]);
  if (!sameKeys(Object.keys(block)) || !refusedFits(list) || !strings.every(fits)) return "malformed";
  return { ...peopleOf(strings), refusedKeys: [...list] };
};
