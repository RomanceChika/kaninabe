import { createHash } from "node:crypto";

export function sha256Of(text: string): string {
  // Under the `u` flag a pair is one code point, so only a lone surrogate matches. UTF-8 would turn it into U+FFFD.
  if (/\p{Surrogate}/u.test(text)) throw new Error("sha256Of: a text with a lone surrogate has no UTF-8 bytes");
  return createHash("sha256").update(text, "utf8").digest("hex");
}
