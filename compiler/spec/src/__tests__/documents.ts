import { ACCESS_KINDS } from "@kaninabe/spec/access";
import { DATA_KINDS } from "@kaninabe/spec/data";
import { DOMAIN_KINDS } from "@kaninabe/spec/domain";
import { PRODUCT_KINDS } from "@kaninabe/spec/product";
import { parseWith } from "@kaninabe/spec/syntax";

export const KINDS = { ...PRODUCT_KINDS, ...DOMAIN_KINDS, ...ACCESS_KINDS, ...DATA_KINDS };
export type Landed = keyof typeof KINDS;
export const LANDED: readonly Landed[] = ["product_roots", "entity_spec", "state_spec", "action_spec", "role_spec", "access_spec", "data_table", "query_spec"];

type Json = string | number | boolean | readonly Json[] | { readonly [key: string]: Json };
export type Doc = Readonly<Record<string, Json>>;

/** One document of each kind that writes every key, all that can stand beside each other in one mapping. */
export const FULL: Readonly<Record<Landed, Doc>> = {
  product_roots: {
    scope: "common", id: "product-roots", roots: { specs: "docs/specs" }, migrations: { opening: "001_schemas.sql", closing: "090_privileges.sql" },
    uses: ["actions", "queries", "data_tables"],
  },
  entity_spec: {
    scope: "common", id: "loan-entity", entity: "loan", table: "loans",
    fields: [
      { name: "id", type: "uuid", auto: true }, { name: "item_label", type: "string", required: true, auto: false, session: false, max_length: 80, min: 1, max: 9 },
      { name: "note", type: "string", required: false, auto: false, session: false, unbounded: "a note has no natural limit", min: 1, max: 9 },
    ],
  },
  state_spec: {
    scope: "common", id: "loan-states", state_machine: "loan", states: [{ id: "on_loan" }, { id: "returned" }], initial: "on_loan", final: ["returned"],
    events: [{ id: "return_item", from: ["on_loan"], to: "returned", by: ["librarian"], guard: true }],
  },
  action_spec: { scope: "backend", id: "return-item", handles: "loan.return_item", input: ["loan.id"], errors: { inherits: "common" } },
  role_spec: { scope: "common", id: "roles", roles: [{ id: "librarian", claim: "staff.is_librarian" }, { id: "staff", kind: "authenticated_default" }] },
  access_spec: { scope: "common", id: "loan-access", entity: "loan", reads: [{ by: "librarian", scope: "all", when: "state == on_loan" }, { by: "staff", scope: "none", when: true }] },
  data_table: {
    scope: "backend", id: "table-loans", table: "loans", entity: "loan", ddl_migration: "010_loans.sql",
    indexes: [{ name: "loans_open_idx", on: ["due_at", "id"], unique: false, where: "state == on_loan" }],
    functions: [{ name: "apply_loan_transition", shape: "transition", migration: "020_return.sql" }, { name: "list_open_loans", shape: "list", migration: "030_list.sql" }],
  },
  query_spec: {
    scope: "backend", id: "query-open-loans", name: "open_loans", for: ["librarian"], source: "loan", scope_used: "all", returns: "many",
    filters: ["state == on_loan"], sort: ["due_at asc", "id asc"], paging: "cursor", projection: ["id", "due_at"],
  },
};

/** One document of each kind that writes only what must be written. */
export const LEAST: Readonly<Record<Landed, Doc>> = {
  product_roots: { scope: "common", id: "product-roots", roots: { specs: "docs/specs" }, uses: ["actions"] },
  entity_spec: { scope: "common", id: "loan-entity", entity: "loan", fields: [{ name: "id", type: "uuid" }] },
  state_spec: FULL.state_spec,
  action_spec: FULL.action_spec,
  role_spec: { scope: "common", id: "roles", roles: [{ id: "librarian", claim: "staff.is_librarian" }] },
  access_spec: FULL.access_spec,
  data_table: {
    scope: "backend", id: "table-loans", table: "loans", entity: "loan", ddl_migration: "010_loans.sql",
  },
  query_spec: { scope: "backend", id: "query-open-loans", name: "open_loans", for: ["librarian"], source: "loan", scope_used: "all", returns: "many", paging: "cursor", projection: ["id"] },
};

/** A table of the framework, which has no entity. */
export const FRAMEWORK: Doc = { scope: "backend", id: "table-domain_events", table: "domain_events", internal: true, framework: "domain_events", ddl_migration: "002_events.sql" };

const isPlace = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** A copy of `doc` in which `change` was done to the mapping at `steps`. */
function changed(doc: Doc, steps: readonly string[], change: (place: Record<string, unknown>) => void): object {
  const copy: Record<string, unknown> = structuredClone(doc);
  let place = copy;
  for (const step of steps) {
    const next = place[step];
    if (!isPlace(next)) throw new Error(`The document has no \`${step}\`.`);
    place = next;
  }
  change(place);
  return copy;
}
/** `events.0.guard`: a list is entered by the number of the item. */
const split = (path: string): readonly [string[], string] => [path.split(".").slice(0, -1), path.split(".").at(-1) ?? ""];

export function without(doc: Doc, path: string): object {
  const [steps, key] = split(path);
  return changed(doc, steps, (place) => { Reflect.deleteProperty(place, key); });
}
export function withValue(doc: Doc, path: string, value: Json): object {
  const [steps, key] = split(path);
  return changed(doc, steps, (place) => { place[key] = value; });
}

export const textOf = (kind: string, doc: object): string => `---\n${JSON.stringify({ doc_type: kind, ...doc })}\n---\n`;

/** Every finding about `doc` as `<check> <pointer>`; none = accepted. */
export const answer = (kind: Landed, doc: object): readonly string[] =>
  parseWith(KINDS[kind].body, textOf(kind, doc), "a.md").findings.map(({ check, at }) => `${check} ${at.pointer ?? ""}`);
