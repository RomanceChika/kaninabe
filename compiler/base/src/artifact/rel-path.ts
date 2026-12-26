import type { RelPath } from "./types.ts";

// The control characters, and the three other characters that act as a line break.
const isRefusedCode = (code: number): boolean => code < 0x20 || code === 0x7f || code === 0x85 || code === 0x2028 || code === 0x2029;

const isSegment = (segment: string): boolean => segment !== "" && segment !== "." && segment !== ".." && !/^\s+$/u.test(segment);

const isRelPath = (text: string): text is RelPath => {
  // Under the `u` flag a pair is one code point, so only an unpaired surrogate matches.
  if (text.includes("\\") || /\p{Surrogate}/u.test(text) || Array.from(text, (char) => char.charCodeAt(0)).some(isRefusedCode)) return false;
  return text.split("/").every(isSegment) && !/^[A-Za-z]:(\/|$)/u.test(text);
};

export function relPath(text: string): RelPath | null {
  return isRelPath(text) ? text : null;
}
