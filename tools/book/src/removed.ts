import type { Finding } from "./finding.ts";
import type { Mark } from "./marks.ts";
import { listedNames } from "./world.ts";

const gone = (path: string, name: string, text: string): Finding => ({ section: Infinity, entry: path, name, text });

/** What the marks of one path of the base book say and the marks of the book no longer do. */
const ofPath = (path: string, base: readonly Mark[], head: readonly Mark[]): Finding[] => {
  if (!head.some((m) => m.path === path)) return [gone(path, "", `${path} is marked as landed in the base book, but not in the book`)];
  const now = listedNames(head, path);
  if (now === undefined) return [];
  const before = listedNames(base, path);
  if (before === undefined) return [gone(path, "", `${path} is marked without a list in the base book, but only with lists in the book`)];
  return [...before].filter((name) => !now.has(name)).map((name) => gone(path, name, `${path}: ${name} is marked as landed in the base book, but not in the book`));
};

export const removedFindings = (base: readonly Mark[], head: readonly Mark[]): Finding[] =>
  [...new Set(base.map((m) => m.path))].flatMap((path) => ofPath(path, base, head));
