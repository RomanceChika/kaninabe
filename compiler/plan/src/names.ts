import { PARAMS } from "@kaninabe/contract/plan";
import { checkId, toCanonicalJson } from "@kaninabe/base/findings";
import type { SourceLoc } from "@kaninabe/base/findings";
import type { Ident, LoweringProblem, NumberedRow, ParamName, QName } from "./types.ts";

const BAD_NAME = checkId("PK1");
/** PostgreSQL cuts a longer name without an error. A name has no character of more than one byte, so its length is its size. */
const MOST_BYTES = 63;
/** PostgreSQL has a column of each of these names in every table, and no quotes make room for another. */
const SYSTEM_COLUMNS: ReadonlySet<string> = new Set(["tableoid", "xmin", "cmin", "xmax", "cmax", "ctid"]);
/** PostgreSQL puts a `_` in front of the name of a table for the type of its arrays, and cuts it to the same size: here no other name is left. */
const NO_TABLE = "_".repeat(MOST_BYTES);
const isIdent = (text: string): text is Ident => /^[a-z_][a-z0-9_]*$/u.test(text) && text.length <= MOST_BYTES && !SYSTEM_COLUMNS.has(text) && text !== NO_TABLE;

/** The only way from a text of a spec to a name of the database. It is narrower than PostgreSQL. */
export function ident(text: string, at: SourceLoc): Ident | LoweringProblem {
  if (isIdent(text)) return text;
  return {
    id: BAD_NAME, class: "invalid", at, subject: { kind: "file", id: at.file },
    message: `${JSON.stringify(text)} cannot be a name of the database.`, fix: `Use a to z, 0 to 9 and _, with no digit in front, and at most ${MOST_BYTES} characters, and no name of a system column of PostgreSQL (${[...SYSTEM_COLUMNS].join(", ")}), and not ${MOST_BYTES} times _.`,
  };
}

/** A name that is written in the source of the framework. */
export function fixedIdent(text: string): Ident {
  if (!isIdent(text)) throw new Error(`not a name of the database: ${JSON.stringify(text)}`);
  return text;
}

/** What `namer` gives for a name that it has reported. */
const STAND_IN = fixedIdent("_");
const isParam = (name: Ident): name is ParamName => name === STAND_IN || name.startsWith(PARAMS.prefix);

/** The name of a parameter of a function. A column may have the same name: who writes the SQL puts the name of the function in front. */
export function paramName(name: Ident): ParamName {
  if (!isParam(name)) throw new Error(`the name of a parameter starts with ${PARAMS.prefix}: ${JSON.stringify(name)}`);
  return name;
}

const isNumbered = (text: string): text is NumberedRow => /^(?:guard|lock)\d+$/u.test(text);
/** The alias of a row that a guard or a lock reads. */
export function numberedRow(kind: "guard" | "lock", index: number): NumberedRow {
  const name = `${kind}${index}`;
  if (!isNumbered(name)) throw new Error(`no number of a row: ${index}`);
  return name;
}

/** `ident` for a plan function. A bad name is reported once for each place, and `_` stands for it in a plan that nobody uses. */
export function namer(report: (problem: LoweringProblem) => void): (text: string, at: SourceLoc) => Ident {
  const known = new Set<string>();
  return (text, at) => {
    const made = ident(text, at);
    if (typeof made === "string") return made;
    const key = toCanonicalJson(made);
    if (!known.has(key)) report(made);
    known.add(key);
    return STAND_IN;
  };
}

/** The name that PostgreSQL would give to the primary key. It is a text, so that it is checked as every other name is. */
export function primaryKeyOf({ name }: { readonly name: QName }): string {
  return `${name.name}_pkey`;
}

/** The key of the input that carries the state a person saw. */
export function expectedKeyOf(stateColumn: string): string {
  return `expected_${stateColumn}`;
}
