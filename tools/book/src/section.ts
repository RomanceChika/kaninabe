import ts from "typescript";
import { outside, specifierOf } from "./exports.ts";
import { bookForm } from "./form.ts";
import type { SectionText } from "./marks.ts";
import { declared, has, isOwned, parse, type Named } from "./source.ts";

/** What the `ts` blocks of a section export. */
export interface Declared {
  /** The exported declarations in the comparable form (`null`: the book's own form cannot be compared). */
  readonly texts: ReadonlyMap<string, string | null>;
  /** The same declarations one by one: an entry that lists a name may export any one of its texts. */
  readonly each: ReadonlyMap<string, readonly (string | null)[]>;
  /** The names of the types and functions, which this section owns. */
  readonly owned: ReadonlySet<string>;
}

/** `export default` is not in the comparable form: what it declares keeps its name, without a node; an expression is `default`. */
const defaulted = (statement: ts.Statement): Named[] => {
  const names = declared(statement).map(([name]) => name);
  return (names.length === 0 ? ["default"] : names).map((name) => [name, undefined]);
};

/** What a statement of a block exports; a name of `export { }`, `export … from` or `export default` has no node: it cannot be compared. */
const exportedBy = (statement: ts.Statement): Named[] => {
  if (ts.isExportAssignment(statement) || has(statement, ts.SyntaxKind.DefaultKeyword)) return defaulted(statement);
  if (ts.isExportDeclaration(statement)) return [...outside(specifierOf(statement), statement.exportClause).keys()].map((name) => [name, undefined]);
  return has(statement, ts.SyntaxKind.ExportKeyword) ? declared(statement) : [];
};

export const readSection = ({ number, tsBlocks }: SectionText): Declared => {
  const statements = tsBlocks.flatMap((block) => [...parse(block, `a ts block of section ${number}`).statements]);
  const nodes = new Map<string, (ts.Node | undefined)[]>();
  for (const [name, node] of statements.flatMap(exportedBy)) nodes.set(name, [...(nodes.get(name) ?? []), node]);
  const owned = [...nodes].filter(([, list]) => list.some((node) => node !== undefined && isOwned(node))).map(([name]) => name);
  return {
    texts: new Map([...nodes].map(([name, list]) => [name, bookForm(list)])),
    each: new Map([...nodes].map(([name, list]) => [name, list.map((node) => bookForm([node]))])),
    owned: new Set(owned),
  };
};
