import { createHash } from "node:crypto";
import { baseTexts, report } from "../commands.ts";
import { finding } from "../finding.ts";
import { scopeInputSchema } from "../input.ts";
import type { Io } from "../main.ts";
import { unitForm } from "./check.ts";
import { briefPath, planPath } from "./papers.ts";
import { readBrief } from "./typed.ts";

/** `gate unit <id>`: the form of the brief of a unit, and of its plan when there is one, as they stand in the work tree. Prints the SHA-256 that a round names. */
export const unitPapers = (unit: string, io: Io): number => {
  const files = [briefPath(unit), planPath(unit)].flatMap((path) => {
    const text = io.read(path, true);
    return text === undefined ? [] : [{ path, text }];
  });
  const [brief] = files.filter(({ path }) => path === briefPath(unit));
  if (brief === undefined) return report("unit", [finding("unit-form", briefPath(unit), "there is no brief")], io);
  const read = readBrief(brief.text);
  const kind = "value" in read ? read.value.kind : "stopper";
  const input = scopeInputSchema.parse({ kind, unit, paths: [], papers: { changes: [], files, sections: [], missing: [] }, bookSections: [], changedLines: 0, reviewerLines: 0 });
  for (const { path, text } of files) io.out(`${path} sha256 ${createHash("sha256").update(text).digest("hex")}`);
  return report("unit", unitForm(input, baseTexts(io)), io);
};
