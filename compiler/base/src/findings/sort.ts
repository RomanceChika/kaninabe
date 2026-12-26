import { toCanonicalJson } from "./canonical-json.ts";
import type { Finding } from "./types.ts";

type Key = string | number | undefined;

const rank = (a: Key, b: Key): number => {
  if (a === b) return 0;
  if (a === undefined) return -1;
  if (b === undefined) return 1;
  return a < b ? -1 : 1;
};

const keysOf = (f: Finding): readonly Key[] => [f.at.file, f.at.pointer, f.at.line, f.check, f.message];

const compare = (a: Finding, b: Finding): number => {
  const other = keysOf(b);
  return keysOf(a).reduce<number>((found, key, i) => found || rank(key, other[i]), 0) || rank(toCanonicalJson(a), toCanonicalJson(b));
};

export function sortFindings(findings: readonly Finding[]): readonly Finding[] {
  return [...findings].sort(compare);
}
