import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { main } from "../main.ts";
import type { Outcome } from "../main.ts";

const fromRoot = (path: string): string => fileURLToPath(new URL(`../../../../${path}`, import.meta.url));

/** The files of the repository that the program reads: the real book and the real module tree, so that a test also shows that the book and the rows below agree, and that the modules are found where the module tree puts them. */
export const book = readFileSync(fromRoot("arch/v3/interfaces.md"), "utf8");
export const modulesFile = readFileSync(fromRoot("arch/v3/module-tree.json"), "utf8");

const row = (command: string, target: string, since: number, unit: string): { command: string; target: string; since: number; row: string } => ({ command, target, since, row: unit });

/** The rows of `gate.routes` as the book holds them, written out here as a file of routes (`book-real.test.ts` shows that they are the rows of `gate.routes` of `architecture.json` and that the book agrees with them). */
export const routes = [
  row("verify", "cli", 1, "F-14a"),
  row("generate", "cli", 1, "F-14a"),
  row("check:migrations", "cli", 4, "F-22"),
  row("check:exposure", "cli", 4, "F-22"),
  row("setup", "conformance", 2, "F-14b"),
  row("samples:db", "conformance", 2, "F-16b"),
  row("oracle", "conformance", 2, "F-14b"),
];
export const routesFile = JSON.stringify(routes);

/** A kept package of the fixtures (`pkg-ok`, `pkg-missing-target`, `pkg-resolves-into-tree`): the folder of its `tree`, and a file beside the tree (`routes.json`, `book.md`), by absolute path. */
export const fixture = (name: string): string => fileURLToPath(new URL(`${name}/tree`, import.meta.url));
export const fixtureFile = (name: string, file: string): string => fileURLToPath(new URL(`${name}/${file}`, import.meta.url));
export const root = (path: string): string => fromRoot(path);

export const DONE: Outcome = { kind: "done", code: 0, stderr: "" };

/** The stand-in `bin` of the stage 1: it serves the routes whose `since` is 1 (`verify` and `generate`) and exits 2 for any other command. */
export const stageOne = (command: string): Outcome => (command === "verify" || command === "generate" ? DONE : { kind: "done", code: 2, stderr: "unknown command" });

export interface Scenario {
  readonly files?: Readonly<Record<string, string>>;
  readonly outcome?: (command: string) => Outcome;
  /** Whether a path of the tree is in it (default: every path is). */
  readonly has?: (relative: string) => boolean;
  /** What `inspect` does for the tree: it gives the links that do not point into it (default: none), or throws `Stop` for a tree that cannot be held to itself. */
  readonly inspect?: () => string[];
}

export interface Report {
  readonly code: number;
  readonly out: string;
  readonly err: string;
  /** The routes that were started, as `<bin> <command>`, in order. */
  readonly started: string[];
  /** The paths of the tree that were looked for, in order. */
  readonly looked: string[];
}

export const PACKAGE = JSON.stringify({ bin: { kaninabe: "bin/kaninabe.mjs" } });

/** Runs `main` over files that are kept in memory (the rows above, the real book and module tree, and a package whose bin is `bin/kaninabe.mjs`) and over routes that answer as the scenario says. */
export const check = (scenario: Scenario, argv: readonly string[] = ["r.json", "m.json", "book.md", "1", "tree"]): Report => {
  const files: Record<string, string> = { "r.json": routesFile, "m.json": modulesFile, "book.md": book, "tree/package.json": PACKAGE, ...scenario.files };
  const started: string[] = [];
  const looked: string[] = [];
  const report = { out: "", err: "", started, looked };
  const code = main(argv, {
    read: (file) => {
      const text = files[file];
      if (text === undefined) throw new Error(`no file ${file}`);
      return text;
    },
    has: (_tree, relative) => {
      report.looked.push(relative);
      return scenario.has?.(relative) ?? true;
    },
    inspect: () => scenario.inspect?.() ?? [],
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
