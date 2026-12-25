import { resolve } from "node:path";
import { expect } from "vitest";
import { main } from "../main.ts";

export interface Result {
  readonly code: number;
  readonly out: string;
  readonly err: string;
  /** The lines of the output before the last one: a finding is a line (the form of the line is not fixed). */
  readonly findings: string[];
}

export const GREEN = "promises: green";
export const countLine = (n: number): string => `promises: ${n} finding(s)`;

/** The files of a scenario, by path. A file that is not in it is a file that is missing. */
export type Files = Readonly<Record<string, string>>;
type Has = (tree: string, relative: string) => boolean;

/** Files given relative to a tree, kept under `tree/`. */
export const inTree = (files: Files): Files => Object.fromEntries(Object.entries(files).map(([path, text]) => [`tree/${path}`, text]));

/** A path is compared once it is made absolute, so that how the tree is written (relative, with a trailing slash) does not matter. */
const norm = (path: string): string => resolve(path);

const listed = (files: Files, dir: string): string[] => {
  const root = norm(dir);
  const found = Object.keys(files).filter((path) => norm(path).startsWith(`${root}/`)).map((path) => norm(path).slice(root.length + 1));
  if (found.length === 0) throw new Error(`no folder ${dir}`);
  return found;
};

/** Runs `main` over files that are kept in memory. `has` is by the files unless one is given. */
export const run = (argv: readonly string[], files: Files, has?: Has): Result => {
  const seen = { out: "", err: "" };
  const code = main(argv, {
    read: (path) => {
      const text = Object.entries(files).find(([key]) => norm(key) === norm(path))?.[1];
      if (text === undefined) throw new Error(`no file ${path}`);
      return text;
    },
    files: (dir) => listed(files, dir),
    has: has ?? ((tree, relative) => Object.keys(files).some((path) => norm(path) === norm(`${tree}/${relative}`) || norm(path).startsWith(`${norm(`${tree}/${relative}`)}/`))),
    out: (text) => void (seen.out += text),
    err: (text) => void (seen.err += text),
  });
  const lines = seen.out.split("\n").filter((line) => line !== "");
  return { code, ...seen, findings: lines.slice(0, -1) };
};

const lastLine = (result: Result): string => result.out.split("\n").filter((line) => line !== "").at(-1) ?? "";

/** A module tree file with a module for each folder. */
export const modulesOf = (...dirs: string[]): string => JSON.stringify({ modules: dirs.map((dir) => ({ name: dir.split("/").pop(), dir })) });

/** `promises <modules> <tree> [<report>]` over the files of the tree and the modules `dirs`. */
export const promises = (tree: Files, dirs: string[], report?: string): Result =>
  run(report === undefined ? ["m.json", "tree"] : ["m.json", "tree", "rep.json"], {
    "m.json": modulesOf(...dirs),
    ...(report === undefined ? {} : { "rep.json": report }),
    ...inTree(tree),
  });

/** `promises notes <tree>`. With `has`, the answer to "is the path in the tree" is the one given. */
export const notes = (tree: Files, has?: Has): Result => run(["notes", "tree"], inTree(tree), has);

/** The text of a note, built so that this file holds no note: the open bracket and the word, then what follows. */
export const noteOf = (path: string): string => `${"[legacy"}: ${path}]`;
/** The same text with a tail of the caller's choice (for a note that is malformed). */
export const noteWith = (tail: string): string => `${"[legacy"}:${tail}`;

export const spec = (...lines: string[]): string => `${lines.join("\n")}\n`;
export const tests = (...titles: string[]): string => titles.map((title) => `it(${JSON.stringify(title)}, () => {});`).join("\n");
type Row = readonly [string, string];
/** A file of a report: its name, its tests, and its status (when not given: `passed` for one or more tests that all passed, `failed` otherwise, as vitest says). */
export type Named = readonly [name: string, rows: readonly Row[], status?: string];
const entryOf = ([name, rows, status]: Named) => ({
  name,
  status: status ?? (rows.length > 0 && rows.every(([, one]) => one === "passed") ? "passed" : "failed"),
  assertionResults: rows.map(([title, one]) => ({ title, fullName: title, status: one })),
});
/** The absolute path of the tree that `promises` is given (a relative `tree`), which is where vitest names the files. */
export const treeRoot = resolve("tree");
/** A report whose entries are named as they are given (a name is a string of the report: absolute, or not). */
export const reportNamed = (...files: readonly Named[]): string => JSON.stringify({ testResults: files.map(entryOf) });
/** A report with one entry for each file, named from the root of the tree (the report names them as absolute paths). */
export const reportFiles = (...files: readonly Named[]): string => reportNamed(...files.map(([name, ...rest]): Named => [`${treeRoot}/${name}`, ...rest]));
/** A report with one entry for the test file `name` (from the root of the tree). */
export const reportIn = (name: string, ...rows: readonly Row[]): string => reportFiles([name, rows]);
/** A report with one entry, for `base/a.test.ts`. */
export const reportOf = (...rows: readonly Row[]): string => reportIn("base/a.test.ts", ...rows);

/** A number as its own token: the line 2 is in `a:2`, and not in `a:12`. */
export const num = (n: number): RegExp => new RegExp(`(?<!\\d)${n}(?!\\d)`);
type Part = string | RegExp;
const holds = (line: string, part: Part): boolean => (typeof part === "string" ? line.includes(part) : part.test(line));

/**
 * Exit 1, the last line says `n` findings (not checked when `n` is null), and one finding names all the parts.
 * Only what the finding names is looked at, not the form of the line.
 */
export const expectRed = (result: Result, n: number | null, ...parts: Part[]): void => {
  expect(result.code).toBe(1);
  expect(lastLine(result)).toMatch(/^promises: \d+ finding\(s\)$/);
  if (n !== null) expect(lastLine(result)).toBe(countLine(n));
  if (parts.length > 0) expect(result.findings.some((line) => parts.every((part) => holds(line, part)))).toBe(true);
};

export const expectGreen = (result: Result): void => {
  expect(result.code).toBe(0);
  expect(lastLine(result)).toBe(GREEN);
};

/** No verdict: exit 2. */
export const expectNoVerdict = (result: Result): void => expect(result.code).toBe(2);

/** The place in the findings of the first one that names every part, or -1. */
export const at = (result: Result, ...parts: Part[]): number => result.findings.findIndex((line) => parts.every((part) => holds(line, part)));
