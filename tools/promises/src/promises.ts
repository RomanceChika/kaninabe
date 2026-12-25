import { resolve } from "node:path";
import type { Finding } from "./finding.ts";
import type { Io } from "./main.ts";
import { readModules } from "./modules.ts";
import type { Module } from "./modules.ts";
import { promisesOf, repeatFindings } from "./promise-lines.ts";
import type { Promised } from "./promise-lines.ts";
import { readReport } from "./report.ts";
import type { Entry } from "./report.ts";
import { isControl, isTest, titlesOf } from "./titles.ts";

const UNRUN: readonly string[] = ["skipped", "pending", "todo", "disabled"];

const missing = (promise: Promised, what: string): Finding => ({
  file: promise.file,
  line: promise.line,
  text: `the promise ${promise.id} of module ${promise.module.name} has no ${what}`,
});

/** The promises of one module, the test files under its folder, and what is missing. */
interface Checked {
  readonly module: Module;
  readonly promises: Promised[];
  readonly findings: Finding[];
  readonly targets: readonly string[];
  readonly titles: ReadonlyMap<string, readonly string[]>;
}

/** The promises of one module with a test and a control in its folder, and what is missing. The test files of the folder, but not those under the folder of a module of the list that is nested in it, are the targets of a report when the module has a promise. */
const checkModule = (io: Io, tree: string, files: readonly string[], module: Module, modules: readonly Module[]): Checked => {
  if (!io.has(tree, module.dir) || !files.some((name) => name.startsWith(`${module.dir}/`))) throw new Error(`the module ${module.name} has a folder that is not in the tree: ${module.dir}`);
  const spec = `${module.dir}/SPEC.md`;
  const { promises, findings } = files.includes(spec) ? promisesOf(module, spec, io.read(`${tree}/${spec}`)) : { promises: [], findings: [] };
  const nested = modules.filter((other) => other.dir.startsWith(`${module.dir}/`)).map((other) => `${other.dir}/`);
  const own = (name: string): boolean => name.startsWith(`${module.dir}/`) && !nested.some((folder) => name.startsWith(folder));
  const targets = promises.length === 0 ? [] : files.filter((name) => own(name) && name.endsWith(".test.ts"));
  const titles = new Map(targets.map((file) => [file, titlesOf(io.read(`${tree}/${file}`))]));
  const found = [...titles.values()].flat();
  for (const promise of promises) {
    if (!found.some((title) => isTest(title, promise.id))) findings.push(missing(promise, "test"));
    if (!found.some((title) => isControl(title, promise.id))) findings.push(missing(promise, "control"));
  }
  return { module, promises, findings, targets, titles };
};

/** What is wrong with the entry of a target file in the report, if anything. */
const problemOf = (entry: Entry | undefined): string | undefined => {
  if (entry === undefined) return "has no entry in the report";
  if (entry.status !== "passed") return `has the status ${entry.status} in the report`;
  if (entry.rows.length === 0) return "has no test in the report";
  const bad = entry.rows.find((row) => row.status !== "passed");
  return bad === undefined ? undefined : `has the test "${bad.title}" with the status ${bad.status} in the report`;
};

/** The findings of a module for a report: each target file has an entry that passed, and each test and control of a promise is among the tests of the entries of the target files. */
const moduleFindings = (root: string, entries: ReadonlyMap<string, Entry>, one: Checked): Finding[] => {
  const entriesOf = one.targets.map((file) => ({ file, entry: entries.get(`${root}/${file}`) }));
  const files = entriesOf.flatMap(({ file, entry }) => {
    const problem = problemOf(entry);
    return problem === undefined ? [] : [{ file, text: `the test file ${file} of module ${one.module.name} ${problem}` }];
  });
  const held = new Set(entriesOf.flatMap(({ entry }) => entry?.rows.map((row) => row.title) ?? []));
  const absent = (promise: Promised, what: string, isKind: (title: string, id: string) => boolean): Finding[] => {
    const title = [...one.titles.values()].flat().find((one) => isKind(one, promise.id) && !held.has(one));
    return title === undefined ? [] : [{ file: promise.file, line: promise.line, text: `the ${what} "${title}" of ${promise.id} is not among the tests of the report of module ${one.module.name}` }];
  };
  return [...files, ...one.promises.flatMap((promise) => [...absent(promise, "test", isTest), ...absent(promise, "control", isControl)])];
};

const unrunFindings = (entries: ReadonlyMap<string, Entry>, reportFile: string): Finding[] =>
  [...entries.values()]
    .flatMap((entry) => entry.rows)
    .filter((row) => UNRUN.includes(row.status))
    .map((row) => ({ file: reportFile, text: `the test "${row.title}" has the status ${row.status}` }));

/** `promises <modules> <tree> [<report>]`: each promise of a module has a test and a control, ids are of the form of K5 and used once, and, with a report, every test file of the modules that have a promise passed in full and nothing is skipped. */
export const promiseFindings = (io: Io, words: readonly string[]): Finding[] => {
  const [modulesFile = "", tree = "", reportFile] = words;
  const modules = readModules(io.read(modulesFile));
  const files = io.files(tree);
  const checked = modules.map((module) => checkModule(io, tree, files, module, modules));
  const base = [...checked.flatMap((one) => one.findings), ...repeatFindings(checked.flatMap((one) => one.promises))];
  if (reportFile === undefined) return base;
  const entries = readReport(io.read(reportFile));
  const root = resolve(tree);
  return [...base, ...checked.flatMap((one) => moduleFindings(root, entries, one)), ...unrunFindings(entries, reportFile)];
};
