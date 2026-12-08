import { classify } from "../../../shared/src/path-class.ts";
import type { PathTable } from "../../../shared/src/path-class.ts";
import { stop } from "../load-facts.ts";
import type { ScopeInput } from "../input.ts";
import { listing } from "./facts.ts";
import { REASONS } from "./reasons.ts";
import type { Sys } from "./sys.ts";

/** What a file that git does not count in lines is worth (brief S0-2b3b, 4.4). */
const UNCOUNTED_FILE = 1801;
const NUMSTAT = /^([0-9]+|-)\t([0-9]+|-)\t([^]+)$/;
const NEVER_COUNTED = new Set(["package-lock.json", "architecture.json"]);
const DOCUMENT_CLASSES = new Set(["design", "book", "plan", "rules-doc", "spec"]);

type Group = "never" | "document" | "data" | "code";

const groupOf = (path: string, recordPath: string | undefined, table: PathTable): Group => {
  const given = classify(path, table).class;
  if (path === recordPath || NEVER_COUNTED.has(path) || given === "generated" || given === "brief") return "never";
  if (DOCUMENT_CLASSES.has(given)) return "document";
  return given === "data" ? "data" : "code";
};

/** The lines of each path of `numstat`, which must list exactly `paths`, each once. */
const linesByPath = (sys: Sys, range: { mergeBase: string; head: string }, paths: readonly string[]): Map<string, number> => {
  const found = new Map<string, number>();
  for (const field of listing(sys, ["--numstat"], range.mergeBase, range.head)) {
    const [, added, deleted, path] = NUMSTAT.exec(field.toString("utf8")) ?? stop(REASONS.gitRead);
    if ((added === "-") !== (deleted === "-") || found.has(path as string)) return stop(REASONS.gitRead);
    found.set(path as string, added === "-" ? UNCOUNTED_FILE : Number(added) + Number(deleted));
  }
  return found.size === paths.length && paths.every((path) => found.has(path)) ? found : stop(REASONS.gitRead);
};

interface Totals {
  readonly paths: number;
  readonly lines: number;
}

/** The lines and the size class of a PR (brief S0-2b3b, 4.4). `paths` are the paths of the whole PR. */
export const sizeOf = (
  sys: Sys,
  pr: { mergeBase: string; head: string; paths: readonly string[]; recordPath: string | undefined; kind: ScopeInput["kind"]; table: PathTable },
): Pick<ScopeInput, "changedLines" | "sizeClass"> => {
  const lines = linesByPath(sys, pr, pr.paths);
  const totals: Record<Group, Totals> = { never: { paths: 0, lines: 0 }, document: { paths: 0, lines: 0 }, data: { paths: 0, lines: 0 }, code: { paths: 0, lines: 0 } };
  for (const path of pr.paths) {
    const group = groupOf(path, pr.recordPath, pr.table);
    totals[group] = { paths: totals[group].paths + 1, lines: totals[group].lines + (lines.get(path) as number) };
  }
  const all = totals.code.lines + totals.data.lines + totals.document.lines;
  if (pr.kind === "carry") return { changedLines: all, sizeClass: "carry" };
  if (totals.data.paths > 0 && totals.code.paths === 0 && totals.document.paths === 0) return { changedLines: totals.data.lines, sizeClass: "data" };
  if (totals.code.paths === 0 && totals.data.paths === 0) return { changedLines: totals.document.lines, sizeClass: "documents" };
  return { changedLines: all, sizeClass: "normal" };
};
