import { posix } from "node:path";
import { matchCommand, usageLines } from "../../shared/src/commands.ts";
import { commands } from "./commands.table.ts";
import { judge } from "./judge.ts";
import { readBookText } from "./marks.ts";
import { Stop } from "./stop.ts";
import { readTree } from "./tree.ts";

/** What `main` does to the outside world. `read` throws when a file cannot be read. */
export interface Io {
  read(file: string): string;
  out(text: string): void;
  err(text: string): void;
}

const need = (io: Io, file: string, what: string): string => {
  try {
    return io.read(file);
  } catch {
    throw new Stop(`cannot read ${what}`);
  }
};

const findingsOf = (io: Io, words: readonly string[]): string[] => {
  const [bookFile = "", modulesFile = "", root = ""] = words; // `matchCommand` has checked that there are three
  const book = readBookText(need(io, bookFile, "the book"));
  const modules = readTree(need(io, modulesFile, "the module tree"));
  return judge({ book, modules, read: (file) => need(io, posix.join(root, file), file) });
};

/** Compares the book with the code and returns the exit code (0 green, 1 findings, 2 no verdict). */
export const main = (argv: readonly string[], io: Io): number => {
  const matched = matchCommand(commands, argv);
  if (matched === undefined) {
    io.out(`${usageLines("book", commands).join("\n")}\n`);
    return 2;
  }
  try {
    const findings = findingsOf(io, matched.rest);
    io.out(findings.map((f) => `book: ${f}\n`).join(""));
    io.out(findings.length === 0 ? "book: green\n" : `book: ${findings.length} finding(s)\n`);
    return findings.length === 0 ? 0 : 1;
  } catch (error) {
    io.err(`book: ${String(error)}\n`); // a `Stop`, or an exception that nothing planned for: none of them is a finding
    return 2;
  }
};
