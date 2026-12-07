import type { ModuleRow } from "../../shared/src/schemas.ts";
import { finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import type { Place } from "./place.ts";

export const BOOK = "arch/v3/interfaces.md";

const quoted = (token: string): string => `\`${token}\``;

/** The tokens of a heading that name a module (or one unit of it): the name or the directory, in backticks. */
const naming = (module: ModuleRow, unit: string | undefined): readonly ((heading: string) => boolean)[] => {
  const names = [module.name, module.dir];
  if (unit !== undefined) {
    return [
      (h) => names.some((n) => h.includes(quoted(`${n}/${unit}`))),
      (h) => names.some((n) => h.includes(quoted(n))) && h.includes(`unit ${quoted(unit)}`),
    ];
  }
  return [(h) => names.some((n) => h.includes(quoted(n)) || h.includes(`\`${n}/`))];
};

/** Whether a section of the book names the module (and the unit) of a place; a section that is missing names nothing. */
const sectionNames = (heading: string | undefined, place: Place): boolean =>
  heading !== undefined && naming(place.module, place.unit).some((test) => test(heading));

export interface BookJudgement {
  readonly found: Finding[];
  /** Whether a rider admitted at least one declared section (the PR then uses its rider). */
  readonly lifted: boolean;
}

/**
 * The book path of a diff, section by section. No section declared is a finding that nothing lifts. A declared section that
 * names the place of the PR is silent; one that names the place of an active rider row that covers the book is lifted; any
 * other earns a finding named with its number. Findings keep the order of `sections`.
 */
export const bookJudgement = (
  sections: readonly number[],
  place: Place,
  headings: ReadonlyMap<number, string>,
  riderPlaces: readonly Place[],
): BookJudgement => {
  if (sections.length === 0) return { found: [finding("book-section", BOOK, "the book changed but no section is declared")], lifted: false };
  const foreign = sections.filter((n) => !sectionNames(headings.get(n), place));
  const unlifted = foreign.filter((n) => !riderPlaces.some((r) => sectionNames(headings.get(n), r)));
  return {
    found: unlifted.map((n) => finding("book-section", `${BOOK}#${n}`, `section ${n} of the book does not name ${place.module.name}`)),
    lifted: unlifted.length < foreign.length,
  };
};
