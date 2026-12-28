import { createHash } from "node:crypto";
import { baseTexts, report, usage } from "../commands.ts";
import { finding } from "../finding.ts";
import { scopeInputSchema } from "../input.ts";
import type { Io } from "../main.ts";
import { unitForm } from "./check.ts";
import { briefPath, paperOf, planPath } from "./papers.ts";
import { readBrief } from "./typed.ts";

/** The brief and the plan of a unit as they stand in the work tree. A file that is there and is not UTF-8 stops the reading. */
export const papersIn = (unit: string, io: Io): { readonly path: string; readonly text: string }[] =>
  [briefPath(unit), planPath(unit)].flatMap((path) => {
    const text = io.read(path, true);
    if (text === undefined && io.read(path) !== undefined) throw new Error(`${path} is not UTF-8`);
    return text === undefined ? [] : [{ path, text }];
  });

/** `gate unit <id>`: the form of the brief of a unit, and of its plan when there is one, as they stand in the work tree. Prints the SHA-256 that a round names. */
export const unitPapers = (unit: string, io: Io): number => {
  const path = briefPath(unit);
  if (paperOf(path)?.unit !== unit) return usage(io);
  const files = papersIn(unit, io);
  const [brief] = files.filter((file) => file.path === path);
  if (brief === undefined) return report("unit", [finding("unit-form", path, "there is no brief")], io);
  const read = readBrief(brief.text);
  const kind = "value" in read ? read.value.kind : "stopper";
  const input = scopeInputSchema.parse({ kind, unit, paths: [], papers: { changes: [], files, sections: [], missing: [] }, bookSections: [], changedLines: 0, reviewerLines: 0 });
  for (const file of files) io.out(`${file.path} sha256 ${createHash("sha256").update(file.text).digest("hex")}`);
  if (files.length === 1) io.out(`${planPath(unit)} is not there`);
  return report("unit", unitForm(input, baseTexts(io)), io);
};
