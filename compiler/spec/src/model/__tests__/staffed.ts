import { treeOf, type FileTree } from "@kaninabe/base/artifact";
import type { Finding } from "@kaninabe/base/findings";
import { readProduct, readSpec, type ProductDecl, type ReadResult } from "@kaninabe/spec/model";

/** A library whose staff take a loan back: the smallest product with a role, a state machine and a condition. */
export const PRODUCT_FILE = "product.md";
const domain = (name: string): string => `docs/specs/domain/${name}.md`;
export const ROLES = domain("roles");
export const STAFF = domain("staff");
export const STAFF_ACCESS = domain("staff-access");
export const LOAN = domain("loan");
export const LOAN_STATES = domain("loan-states");
export const LOAN_ACCESS = domain("loan-access");

export const document = (...lines: readonly string[]): string => ["---", ...lines, "---", "", "# Library", ""].join("\n");
export const FILES: Readonly<Record<string, string>> = {
  [PRODUCT_FILE]: document("doc_type: product_roots", "scope: common", "id: product-roots", "roots:", "  specs: docs/specs", "migrations:", "  opening: 001_schemas.sql", "  closing: 090_privileges.sql", "uses:", "  - data_tables"),
  [ROLES]: document("doc_type: role_spec", "scope: common", "id: roles", "roles:", "  - id: librarian", "    claim: staff.is_librarian", "  - id: employee", "    kind: authenticated_default"),
  [STAFF]: document("doc_type: entity_spec", "scope: common", "id: staff-entity", "entity: staff", "table: staff", "fields:", "  - name: id", "    type: uuid", "    required: true", "  - name: is_librarian", "    type: boolean", "    required: true", "    session: true"),
  [STAFF_ACCESS]: document("doc_type: access_spec", "scope: common", "id: staff-access", "entity: staff", "reads:", "  - by: employee", "    scope: all", "    when: id == actor.id"),
  [LOAN]: document("doc_type: entity_spec", "scope: common", "id: loan-entity", "entity: loan", "fields:", "  - name: id", "    type: uuid", "    auto: true", "  - name: state", "    type: state(loan)", "  - name: due_at", "    type: datetime"),
  [LOAN_STATES]: document("doc_type: state_spec", "scope: common", "id: loan-states", "state_machine: loan", "states:", "  - id: on_loan", "  - id: returned", "initial: on_loan", "final: [returned]", "events:", "  - id: return_item", "    from: [on_loan]", "    to: returned", "    by: [librarian]", "    guard: true"),
  [LOAN_ACCESS]: document("doc_type: access_spec", "scope: common", "id: loan-access", "entity: loan", "reads:", "  - by: librarian", "    scope: all", "    when: state == on_loan"),
};
export const textOf = (file: string): string => FILES[file] ?? "";

/** The printable characters of ASCII that a pattern does not take, so that a test can go through every one of them. */
export const charactersOutside = (taken: RegExp): readonly string[] => Array.from({ length: 95 }, (_, index) => String.fromCodePoint(0x20 + index)).filter((one) => !taken.test(one));

/** One change of a file: a part that stands in it once, and what stands there instead. `null` as the file takes it away, and a text makes a new one. */
export type Change = readonly [file: string, from: string, to: string] | readonly [file: string, whole: string | null];

export function changed(changes: readonly Change[]): Readonly<Record<string, string>> {
  const files = new Map(Object.entries(FILES));
  for (const [file, from, to] of changes) {
    const text = files.get(file);
    if (from === null) files.delete(file);
    else if (to === undefined) files.set(file, from);
    else if (text === undefined || text.split(from).length !== 2) throw new Error(`${JSON.stringify(from)} does not stand once in ${file}`);
    else files.set(file, text.replace(from, () => to));
  }
  return Object.fromEntries(files);
}

export function productOf(text: string): ProductDecl {
  const product = readProduct(text);
  if (!product.ok) throw new Error(JSON.stringify(product.findings));
  return product.value;
}
export const readFiles = (files: Readonly<Record<string, string>>, tree: (files: Readonly<Record<string, string>>) => FileTree = treeOf): ReadResult => readSpec(productOf(files[PRODUCT_FILE] ?? ""), tree(files));

/** A finding as `check file pointer`. */
export const placeOf = ({ check, at }: Finding): string => `${check} ${at.file} ${at.pointer ?? "?"}`;
/** What this version says of every product, because it reads no table yet. */
export const TABLES_UNREAD = `P5 ${PRODUCT_FILE} uses[0]`;
export const read = (...changes: readonly Change[]): ReadResult => readFiles(changed(changes));

/** What this version says of the library as it is: it reads no table and resolves no document of the domain yet. */
export const ALWAYS: readonly string[] = [...Object.keys(FILES).filter((file) => file !== PRODUCT_FILE).toSorted().map((file) => `P5 ${file} doc_type`), TABLES_UNREAD];
/** How the findings of a changed library differ from those of the library as it is: the new ones, and `no …` for each that is not there any more, so that neither can go unseen. */
export function found(...changes: readonly Change[]): readonly string[] {
  const places = read(...changes).findings.map(placeOf);
  return [...places.filter((place) => !ALWAYS.includes(place)), ...ALWAYS.filter((place) => !places.includes(place)).map((place) => `no ${place}`)];
}
/** Findings of one file, as `check pointer`. */
export const foundIn = (file: string, ...changes: readonly Change[]): readonly string[] => found(...changes).map((place) => place.replace(` ${file} `, " "));
