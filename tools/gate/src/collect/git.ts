import { stop } from "../load-facts.ts";
import { REASONS } from "./reasons.ts";

/** The decoder of text that must be UTF-8: it refuses an invalid byte and keeps a byte order mark. */
export const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** The fields of a `-z` listing: every field ends with a NUL, and nothing follows the last one. */
export const fieldsOf = (bytes: Buffer): Buffer[] => {
  const fields: Buffer[] = [];
  let from = 0;
  for (let at = bytes.indexOf(0, from); at !== -1; at = bytes.indexOf(0, from)) {
    fields.push(bytes.subarray(from, at));
    from = at + 1;
  }
  return from === bytes.length ? fields : stop(REASONS.gitRead);
};
