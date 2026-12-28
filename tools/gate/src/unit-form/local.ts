import { createHash } from "node:crypto";
import { baseTexts, report, usage } from "../commands.ts";
import { finding } from "../finding.ts";
import { scopeInputSchema } from "../input.ts";
import { required } from "../collect/read.ts";
import type { GitRead } from "../git-read/reader.ts";
import type { Io } from "../main.ts";
import { unitForm } from "./check.ts";
import { briefPath, paperOf, planPath } from "./papers.ts";
import { misplaced } from "./places.ts";
import { namedIn, readBrief, readPlan } from "./typed.ts";

/** The brief and the plan of a unit as they stand in the work tree. A file that is there and is not UTF-8 stops the reading. */
export const papersIn = (unit: string, io: Io): { readonly path: string; readonly text: string }[] =>
  [briefPath(unit), planPath(unit)].flatMap((path) => {
    const text = io.read(path, true);
    if (text === undefined && io.read(path) !== undefined) throw new Error(`${path} is not UTF-8`);
    return text === undefined ? [] : [{ path, text }];
  });

/** The commit that the work started from. */
export const baseOf = (git: GitRead): string => required(git.mergeBases("refs/remotes/origin/dev", "HEAD")).join();

/** What the tree says of the entries of the papers: a file that the plan names and the base does not have is one that the unit adds. */
const inTree = (brief: string, plan: string, git: GitRead) => {
  const named = namedIn(brief, plan);
  const [before = [], head = []] = [baseOf(git), "HEAD"].map((commit) => required(git.treeListing(commit)).map((entry) => entry.path));
  const added = named.contentAt.filter((entry) => !entry.endsWith("/") && !before.includes(entry));
  return { changes: added.map((path) => ({ path, status: "A" })), misplaced: misplaced(named, before, head) };
};

const questionsIn = (plan: string): number => {
  const read = readPlan(plan);
  return "value" in read ? read.value.questions.length : 0;
};

/** `gate unit <id>`: the form of the brief of a unit, and of its plan when there is one, as they stand in the work tree, and whether what they name can be there. Prints the SHA-256 that a round names, and `open` while a question is left. */
export const unitPapers = (unit: string, io: Io, git: GitRead): number => {
  const path = briefPath(unit);
  if (paperOf(path)?.unit !== unit) return usage(io);
  const files = papersIn(unit, io);
  const [brief] = files.filter((file) => file.path === path);
  if (brief === undefined) return report("unit", [finding("unit-form", path, "there is no brief")], io);
  const read = readBrief(brief.text);
  const kind = "value" in read ? read.value.kind : "stopper";
  const plan = files.slice(1).map((file) => file.text).join("");
  const papers = { files, sections: [], missing: [], changedSections: [], ...inTree(brief.text, plan, git) };
  const input = scopeInputSchema.parse({ kind, unit, paths: [], papers, bookSections: [], changedLines: 0, reviewerLines: 0 });
  for (const file of files) io.out(`${file.path} sha256 ${createHash("sha256").update(file.text).digest("hex")}`);
  if (files.length === 1) io.out(`${planPath(unit)} is not there`);
  const found = unitForm(input, baseTexts(io));
  const left = questionsIn(plan);
  if (found.length > 0 || left === 0) return report("unit", found, io);
  io.out(`gate unit: open, ${left} question(s)`);
  return 1;
};
