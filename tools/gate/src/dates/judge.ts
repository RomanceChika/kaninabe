import { readDates } from "../../../shared/src/dates.ts";
import { finding, type Finding } from "../finding.ts";
import { globMatches } from "../glob.ts";

export const TABLE = "plan/dates.json";
export const NAMED = ["architecture.json", "bindings.yaml"];
const LITERAL = /(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/;

/** The files where no date may be written: the workflows, the two design files, the tool sources outside `__tests__/`. */
export const isTarget = (path: string): boolean =>
  NAMED.includes(path) || globMatches(".github/**", path) || (globMatches("tools/*/src/**", path) && !path.split("/").includes("__tests__"));

/** The text of each tracked file that matters (undefined: not readable as text, or absent) to the findings. No input or output. */
export const datesFindings = (files: ReadonlyMap<string, string | undefined>): Finding[] => {
  const read = readDates(files.get(TABLE));
  const found = read.kind === "refused" ? [finding("dates-table", TABLE, files.has(TABLE) && files.get(TABLE) === undefined ? "is not text" : read.reason)] : [];
  for (const [path, text] of files) {
    if (!isTarget(path)) continue;
    if (text === undefined) found.push(finding("dates-unreadable", path, "is not text"));
    else if (LITERAL.test(text)) found.push(finding("date-literal", path, "holds a date"));
  }
  return found;
};
