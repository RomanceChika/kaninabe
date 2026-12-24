import { readBook } from "../../shared/src/book-reader.ts";
import { matchCommand, usageLines } from "../../shared/src/commands.ts";
import { bookFindings, readRoutes as readBookRoutes } from "./book-routes.ts";
import { commands } from "./commands.table.ts";
import { readBin, readRoutes } from "./gate.ts";
import { linkFinding, servedFindings } from "./judge.ts";
import { readModules } from "./modules.ts";
import type { Ran, Result, Route } from "./judge.ts";
import { Stop } from "./stop.ts";

/** What a route did when it was started: it ended (with an exit code, or none when a signal ended it), or it did not end in time; or it was not started, because its bin is not a file inside the copy. */
export type Outcome = { readonly kind: "done"; readonly code: number | null; readonly stderr: string } | { readonly kind: "timeout" } | { readonly kind: "not-started"; readonly why: string };

/** What `main` does to the outside world. `read` throws when a file cannot be read. `has` says whether a path of the tree (relative to its root) is a file or a folder of it. `inspect` returns the links of the tree that do not point to a file of the tree (a link that dangles, or leaves the tree), and throws `Stop` for a file that is neither a file, a folder nor a link. `run` starts `node <bin> <command>` on a copy of the tree made for that route, as an ordinary program with a small environment. */
export interface Io {
  read(file: string): string;
  has(tree: string, relative: string): boolean;
  inspect(tree: string): string[];
  run(tree: string, bin: string, command: string): Outcome;
  out(text: string): void;
  err(text: string): void;
}

const resultOf = (code: number | null): Result => {
  if (code === 0) return { served: true };
  return { served: false, why: code === null ? "it did not end with an exit code" : `it exited with ${code}` };
};

/** Every route run once, when its target is in the tree. It stops at a route that does not end, and at a target that is not a module of the module tree. A package without a bin serves no route. */
const runAll = (io: Io, tree: string, bin: string | undefined, routes: readonly Route[], modules: ReadonlyMap<string, string>): Ran[] =>
  routes.map((route) => {
    const dir = modules.get(route.target);
    if (dir === undefined) throw new Stop(`route ${route.command} has the target ${route.target}, which is not a module of the module tree`);
    if (!io.has(tree, dir)) return { route, result: { served: false, why: `its target ${route.target} (${dir}) is not in the tree` } };
    if (bin === undefined) return { route, result: { served: false, why: "the package of the tree has no bin" } };
    const outcome = io.run(tree, bin, route.command);
    if (outcome.kind === "timeout") throw new Stop(`route ${route.command} did not end in time`);
    if (outcome.kind === "not-started") return { route, result: { served: false, why: outcome.why } };
    return { route, result: resultOf(outcome.code) };
  });

const need = (io: Io, file: string, what: string): string => {
  try {
    return io.read(file);
  } catch {
    throw new Stop(`cannot read ${what}`);
  }
};

const stageOf = (word: string): number => {
  if (!/^\d+$/.test(word)) throw new Stop("the stage is not a whole number");
  return Number(word);
};

const findingsOf = (io: Io, words: readonly string[]): string[] => {
  const [routesFile = "", modulesFile = "", book = "", stageWord = "", tree = ""] = words; // `matchCommand` has checked that there are five
  const stage = stageOf(stageWord);
  const routes = readRoutes(need(io, routesFile, "the file of routes"));
  const modules = readModules(need(io, modulesFile, "the module tree"));
  const rows = readBookRoutes(readBook(need(io, book, "the book")));
  const bin = readBin(need(io, `${tree}/package.json`, "the package.json of the tree"));
  const links = io.inspect(tree); // whether or not its package has a bin
  const ran = links.length === 0 ? servedFindings(runAll(io, tree, bin, routes, modules), stage) : links.map(linkFinding); // with such a link no route is run: a write through it would change a file outside
  return [...ran, ...bookFindings(routes, rows)];
};

/** Checks the routes on the exported tree and returns the exit code (0 green, 1 findings, 2 no verdict). */
export const main = (argv: readonly string[], io: Io): number => {
  const matched = matchCommand(commands, argv);
  if (matched === undefined) {
    io.out(`${usageLines("dist-check", commands).join("\n")}\n`);
    return 2;
  }
  try {
    const findings = findingsOf(io, matched.rest);
    io.out(findings.map((f) => `dist-check: ${f}\n`).join(""));
    io.out(findings.length === 0 ? "dist-check: green\n" : `dist-check: ${findings.length} finding(s)\n`);
    return findings.length === 0 ? 0 : 1;
  } catch (error) {
    io.err(`dist-check: ${error instanceof Error ? error.message : String(error)}\n`); // a `Stop`, or an exception that nothing planned for: none of them is a finding
    return 2;
  }
};
