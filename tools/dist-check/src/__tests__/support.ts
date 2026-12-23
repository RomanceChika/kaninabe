import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { main } from "../main.ts";
import type { Outcome } from "../main.ts";

const fromRoot = (path: string): string => fileURLToPath(new URL(`../../../../${path}`, import.meta.url));

/** The files of the repository that the program reads: the real ones, so that a test also shows that the book and `gate.routes` agree. */
export const architecture = readFileSync(fromRoot("architecture.json"), "utf8");
export const book = readFileSync(fromRoot("arch/v3/interfaces.md"), "utf8");

/** A kept package of the fixtures (`pkg-ok`, `pkg-missing-target`, `pkg-resolves-into-tree`), by its absolute path. */
export const fixture = (name: string): string => fileURLToPath(new URL(name, import.meta.url));
export const root = (path: string): string => fromRoot(path);

export const DONE: Outcome = { kind: "done", code: 0, stderr: "" };

/** The stand-in `bin` of the stage 1: it serves the routes whose `since` is 1 (`verify` and `generate`) and exits 2 for any other command. */
export const stageOne = (command: string): Outcome => (command === "verify" || command === "generate" ? DONE : { kind: "done", code: 2, stderr: "unknown command" });

export interface Scenario {
  readonly files?: Readonly<Record<string, string>>;
  readonly outcome?: (command: string) => Outcome;
  /** What `inspect` does for the tree: it throws `Stop` for a tree that cannot be held to itself. */
  readonly inspect?: () => void;
}

export interface Report {
  readonly code: number;
  readonly out: string;
  readonly err: string;
  /** The routes that were started, as `<bin> <command>`, in order. */
  readonly started: string[];
}

export const PACKAGE = JSON.stringify({ bin: { kaninabe: "bin/kaninabe.mjs" } });

/** Runs `main` over files that are kept in memory (the real architecture.json and book, and a package whose bin is `bin/kaninabe.mjs`) and over routes that answer as the scenario says. */
export const check = (scenario: Scenario, argv: readonly string[] = ["a.json", "book.md", "1", "tree"]): Report => {
  const files: Record<string, string> = { "a.json": architecture, "book.md": book, "tree/package.json": PACKAGE, ...scenario.files };
  const report = { out: "", err: "", started: [] as string[] };
  const code = main(argv, {
    read: (file) => {
      const text = files[file];
      if (text === undefined) throw new Error(`no file ${file}`);
      return text;
    },
    inspect: () => scenario.inspect?.(),
    run: (_tree, bin, command) => {
      report.started.push(`${bin} ${command}`);
      return (scenario.outcome ?? stageOne)(command);
    },
    out: (text) => void (report.out += text),
    err: (text) => void (report.err += text),
  });
  return { code, ...report };
};

/** The book with the text `from` (which it must hold) replaced by `to`. */
export const bookWith = (from: string, to: string): string => {
  if (!book.includes(from)) throw new Error(`the book does not hold ${from}`);
  return book.replace(from, to);
};
