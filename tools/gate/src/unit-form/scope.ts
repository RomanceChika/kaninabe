import { BOOK } from "../book-rule.ts";
import { finding } from "../finding.ts";
import type { Finding } from "../finding.ts";
import type { ScopeInput } from "../input.ts";
import { briefPath, isOwnPaper } from "./papers.ts";
import { admits, bookSectionsOf } from "./touches.ts";
import { readBrief } from "./typed.ts";

/** The sections of the book that the pull request changes and the scope does not name (-1 is the text before the first section, or a book that cannot be compared). */
const sectionFindings = (input: ScopeInput, touches: readonly string[]): Finding[] => {
  const named = bookSectionsOf(touches);
  if (named === "all" || !input.paths.includes(BOOK)) return [];
  return input.bookSections.filter((n) => !named.has(n)).map((n) => finding("brief-outside", `${BOOK}#${n}`, "outside the scope of the brief"));
};

/** `gate brief-scope`: every path of the pull request is inside `scope.touches` of its brief, or is one of the papers of the unit. */
export const unitScope = (input: ScopeInput): Finding[] => {
  const { papers, unit } = input;
  const others = input.paths.filter((path) => !isOwnPaper(unit, path));
  if (papers === undefined || others.length === 0) return [];
  const path = unit === undefined ? "(pr)" : briefPath(unit);
  const read = readBrief(papers.files.find((file) => file.path === path)?.text ?? "");
  if ("errors" in read) return [finding("brief-unreadable", path, "there is no brief of the unit that can be read")];
  const { touches } = read.value;
  return [
    ...others.filter((p) => !touches.some((entry) => admits(entry, p))).map((p) => finding("brief-outside", p, "outside the scope of the brief")),
    ...sectionFindings(input, touches),
  ];
};
