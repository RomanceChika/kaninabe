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
export const sectionNames = (heading: string | undefined, place: Place): boolean =>
  heading !== undefined && naming(place.module, place.unit).some((test) => test(heading));

/** The findings for the book path of a diff: no section declared, or a declared section that does not name the place. */
export const bookFindings = (sections: readonly number[], place: Place, headings: ReadonlyMap<number, string>): Finding[] => {
  if (sections.length === 0) return [finding("book-section", BOOK, "the book changed but no section is declared")];
  return sections
    .filter((n) => !sectionNames(headings.get(n), place))
    .map((n) => finding("book-section", `${BOOK}#${n}`, `section ${n} of the book does not name ${place.module.name}`));
};
