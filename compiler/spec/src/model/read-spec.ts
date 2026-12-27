import type { FileTree } from "@kaninabe/base/artifact";
import { sortFindings } from "@kaninabe/base/findings";
import type { KindId } from "@kaninabe/spec/syntax";
import { sight, whereOfFile, type Sight } from "./documents.ts";
import { PLACEMENTS, plainPath, PRODUCT_FILE, UNREAD_KINDS } from "./placements.ts";
import { PRODUCT } from "./read-product.ts";
import { Report, type Where } from "./report.ts";
import type { Blocked, GroupStatus, KindGroup, Origin, ProductDecl, ReadResult } from "./types.ts";

const inProduct = (pointer: string): Origin => ({ file: PRODUCT_FILE, pointer });
const whereOf = (pointer: string): Where => ({ origin: inProduct(pointer), subject: PRODUCT });
type Closed = Extract<GroupStatus, { readonly state: "unselected" }> | Blocked;

/** What the declaration of the product asks for and this version cannot give. */
function checkDecl({ uses, implemented, at, $at }: ProductDecl, report: Report): void {
  uses.forEach((group, index) => {
    report.add("unsupported", whereOf(at.uses[index] ?? $at), { message: `The documents of \`${group}\` are not read in this version.`, fix: group === "data_tables" ? "Read the product with a version that reads the tables." : `Take \`${group}\` out of \`uses\`.` });
  });
  if (!uses.includes("data_tables")) report.add("missing", whereOf($at), { message: "The entities have no tables: `uses` does not name `data_tables`.", fix: "Add `data_tables`, and write a `data_table` for every entity." });
  if (implemented !== null) report.add("unsupported", whereOf(at.implemented), { message: "`implemented` is not supported in this version.", fix: "Remove it: everything that the specs declare is generated." });
}

/** No group beside the domain is read yet, so each is either not asked for or stopped: `invalid` when a document of it is there, because that one is refused. */
function closedGroups(uses: readonly KindGroup[], refused: readonly KindId[]): Readonly<Record<KindGroup, Closed>> {
  const of = (group: KindGroup): Closed => (uses.includes(group) ? { state: "blocked", reason: refused.some((kind) => UNREAD_KINDS[kind] === group) ? "invalid" : "missing" } : { state: "unselected" });
  return {
    actions: of("actions"), queries: of("queries"), data_tables: of("data_tables"), notifications: of("notifications"), jobs: of("jobs"), config: of("config"), auth: of("auth"),
    guarantees: of("guarantees"), external: of("external"), surface: of("surface"), screens: of("screens"), usecases: of("usecases"), ux_principles: of("ux_principles"), design_tokens: of("design_tokens"),
  };
}

/** The documents of the domain, and a finding for everything below the root of the specs that nobody reads. */
function sightDomain(product: ProductDecl, tree: FileTree, { domain, rest }: { readonly domain: Report; readonly rest: Report }): Sight {
  const root = plainPath(product.roots.specs ?? "");
  if (root === null) {
    rest.add("missing", whereOf(product.$at), { message: "`roots.specs` names no directory of the product.", fix: "Write `roots.specs`." });
    return { documents: [], refused: [] };
  }
  const places = PLACEMENTS.filter(({ group }) => group === "domain");
  const dirs = places.flatMap(({ paths }) => paths.map((path) => `${root}/${path}`));
  // A path at, below or above the directory: when the directory above cannot be read, neither can the domain.
  const isOfDomain = (path: string): boolean => dirs.some((dir) => path === dir || path.startsWith(`${dir}/`) || dir.startsWith(`${path}/`));
  const reportFor = (path: string, kind?: KindId): Report => (isOfDomain(path) || places.some(({ kinds }) => kinds.some((own) => own === kind)) ? domain : rest);
  return sight(root, tree, reportFor);
}

/** The domain is found and not resolved in this version, so whatever it holds is an error, and so is a domain that holds nothing: nobody may take the answer for a product that was checked. */
function refuseDomain({ documents }: Sight, whole: Where, report: Report): "missing" | "invalid" {
  if (documents.length === 0 && !report.failed) {
    report.add("missing", whole, { message: "The product has no document of the domain.", fix: "Write the roles, the entities and what belongs to them in the directory `domain` below `roots.specs`." });
    return "missing";
  }
  for (const { file, kind } of documents) {
    report.add("unsupported", whereOfFile(file, "doc_type"), { message: `A document of the kind \`${kind}\` is found and not read further in this version.`, fix: "Read the product with a version that resolves the domain." });
  }
  return "invalid";
}

/** Looks at everything below the root of the specs. Every problem is a finding, and in this version one of them always is an error, so there is no specification. */
export function readSpec(product: ProductDecl, tree: FileTree): ReadResult {
  const [domain, rest] = [new Report(), new Report()];
  checkDecl(product, rest);
  const seen = sightDomain(product, tree, { domain, rest });
  const reason = refuseDomain(seen, whereOf(product.$at), domain);
  return {
    spec: null,
    complete: null,
    findings: sortFindings([...rest.findings, ...domain.findings]),
    groups: { domain: { state: "blocked", reason }, ...closedGroups(product.uses, seen.refused) },
  };
}
