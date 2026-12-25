import { posix } from "node:path";
import { main } from "../main.ts";

export const FINDINGS = "compiler/base/src/findings/index.ts";
export const ARTIFACT = "compiler/base/src/artifact/index.ts";
export const EXPR = "compiler/expr/src/index.ts";
/** The entry of the module `base` itself, which has units. */
export const BASE_INDEX = "compiler/base/src/index.ts";
/** An entry that the module tree does not give: only a mark names it. */
export const EXTRA = "compiler/expr/src/extra/index.ts";
export const EMPTY = "export {};\n";

export const MODULES = JSON.stringify({
  modules: [
    { name: "base", dir: "compiler/base", units: ["findings", "artifact"] },
    { name: "expr", dir: "compiler/expr", units: [] },
  ],
});

/** The `ts` declarations of the three sections of the small book. */
export const SECTION_1 = `export interface SourceLoc { file: string; line?: number }        // where
export type Severity = 'error' | 'warning';
export function hasError(findings: readonly Severity[]): boolean;   // no body in the book`;
export const SECTION_2 = `export interface Note { at: SourceLoc }`;
export const SECTION_3 = `export type Term = { op: string };`;

/** The line that marks `entry` as landed. */
export const mark = (entry: string): string => `Landed: \`${entry}\``;

/** The entries that each section of the small book marks. */
export type Marks = Readonly<Record<number, readonly string[]>>;
export const MARKS: Marks = { 1: [FINDINGS], 2: [ARTIFACT] };

/** One section: its heading, each mark as its own paragraph, and its `ts` block. */
export const sectionOf = (number: number, block: string, entries: readonly string[] = []): string =>
  [`## ${number}. section ${number}`, "", ...entries.flatMap((entry) => [mark(entry), ""]), "```ts", block, "```", ""].join("\n");

export const bookOf = (one: string = SECTION_1, two: string = SECTION_2, three: string = SECTION_3, marks: Marks = MARKS): string =>
  ["# a small book", "", ...[one, two, three].map((block, i) => sectionOf(i + 1, block, marks[i + 1]))].join("\n");

/** The small book with these marks. */
export const marked = (marks: Marks): string => bookOf(SECTION_1, SECTION_2, SECTION_3, marks);

export const CODE_1 = `export interface SourceLoc { readonly file: string; readonly line?: number }
export type Severity = 'error' | 'warning';
export function hasError(findings: readonly Severity[]): boolean {
  return findings.includes('error');
}
`;
export const CODE_2 = `import type { SourceLoc } from "../findings/index.ts";
export interface Note { readonly at: SourceLoc }
`;

/** How a finding names a section and the entries that it marks. */
export const at = (section: number, ...entries: readonly string[]): string => `section ${section} (${entries.join(", ")})`;

export interface Scenario {
  /** Files by path, over the small book, module tree and entries; `undefined` takes a file away. */
  readonly files?: Readonly<Record<string, string | undefined>>;
}

export interface Report {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

export const ARGV = ["book.md", "m.json", "tree"] as const;

/** Runs `main` over files that are kept in memory. */
export const check = (scenario: Scenario = {}): Report => {
  const files: Record<string, string | undefined> = {
    "book.md": bookOf(),
    "m.json": MODULES,
    [`tree/${FINDINGS}`]: CODE_1,
    [`tree/${ARTIFACT}`]: CODE_2,
    [`tree/${BASE_INDEX}`]: EMPTY,
    [`tree/${EXPR}`]: EMPTY,
    ...scenario.files,
  };
  const report = { out: "", err: "" };
  const code = main(ARGV, {
    read: (file) => {
      const text = files[posix.normalize(file)];
      if (text === undefined) throw new Error(`no file ${file}`);
      return text;
    },
    out: (text) => {
      report.out += text;
    },
    err: (text) => {
      report.err += text;
    },
  });
  return { code, ...report };
};

/** A verdict with no finding. */
export const GREEN: Report = { code: 0, out: "book: green\n", err: "" };

/** A verdict with exactly these findings. */
export const red = (...findings: string[]): Report => ({
  code: 1,
  out: `${findings.map((f) => `book: ${f}\n`).join("")}book: ${findings.length} finding(s)\n`,
  err: "",
});

/** The text with `from` (which it must hold) replaced by `to`. */
export const edit = (text: string, from: string, to: string): string => {
  if (!text.includes(from)) throw new Error(`the text does not hold ${from}`);
  return text.replace(from, to);
};
