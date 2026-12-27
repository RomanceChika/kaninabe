import { relPath, type RelPath } from "@kaninabe/base/artifact";
import type { KindId } from "@kaninabe/spec/syntax";
import type { KindGroup, Placement, ProductDecl } from "./types.ts";

export const PRODUCT_FILE = "product.md";

/** The one table that says where a kind of document lives: `product.md` at the root of the product, everything else below `roots.specs`. */
export const PLACEMENTS: readonly Placement[] = [
  { group: "product", kinds: ["product_roots"], shape: "file", paths: [PRODUCT_FILE], guide: "none", resolveAfter: [] },
  { group: "domain", kinds: ["role_spec", "entity_spec", "state_spec", "access_spec", "invariant_spec"], shape: "dir", paths: ["domain"], guide: "prose", resolveAfter: [] },
];

/** The group of every kind that is not read yet. A kind gets its row in `PLACEMENTS` with the reader of its group, and leaves this table then. */
export const UNREAD_KINDS: Readonly<Partial<Record<KindId, KindGroup>>> = {
  action_spec: "actions", query_spec: "queries", data_table: "data_tables", notification_spec: "notifications", job_spec: "jobs", config_spec: "config", auth_spec: "auth", guarantee_spec: "guarantees",
  external_spec: "external", surface_spec: "surface", screen_spec: "screens", chrome_spec: "screens", usecase_spec: "usecases", ux_principles_spec: "ux_principles", design_token_spec: "design_tokens",
};

/** A path below the root of the product, or null. It becomes a pattern for the shell, where `*` or `{a,b}` would stand for other places: only letters, digits, `_`, `.` and `-` are taken in its parts. */
export const plainPath = (text: string): RelPath | null => (/^[\w./-]+$/u.test(text) ? relPath(text) : null);

/** What the shell puts in the snapshot for `readSpec`: the whole tree of the specs. With the known places alone, a document in a wrong place would never be seen. */
export function wantedGlobs(product: ProductDecl): readonly string[] {
  const root = plainPath(product.roots.specs ?? "");
  return root === null ? [] : [`${root}/**/*`];
}
