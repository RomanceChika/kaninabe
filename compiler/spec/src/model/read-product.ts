import { sortFindings, type Result } from "@kaninabe/base/findings";
import { kindOf, namesAt, readDoc, whereOfFile, type Doc } from "./documents.ts";
import { plainPath, PRODUCT_FILE } from "./placements.ts";
import { Report } from "./report.ts";
import { idProblem } from "./spelling.ts";
import type { ProductDecl } from "./types.ts";

/** The product itself, as the owner of a finding. */
export const PRODUCT = { kind: "product", id: "product" } as const;

const PATH_FIX = "Write a path of letters, digits, `_`, `.` and `-`, with `/` between the parts and without `.`, `..` or a `/` at an end.";

function checkProduct(doc: Doc<"product_roots">, report: Report): void {
  const { raw, origin } = doc;
  report.spelled("id", [{ name: raw.id, origin: origin(raw, "id") }], { subject: PRODUCT, problemOf: idProblem });
  report.unique("group of `uses`", namesAt(doc, { node: raw, key: "uses", names: raw.uses }), PRODUCT);
  if (plainPath(raw.roots.specs) === null) {
    report.add("invalid", { origin: origin(raw.roots, "specs"), subject: PRODUCT }, { message: `\`${raw.roots.specs}\` is no directory of the product.`, fix: PATH_FIX });
  }
  const { migrations } = raw;
  if (migrations === undefined) return;
  const files = (["opening", "closing"] as const).map((key) => ({ name: migrations[key], origin: origin(migrations, key) }));
  for (const file of files) if (plainPath(file.name) === null) report.add("invalid", { origin: file.origin, subject: PRODUCT }, { message: `\`${file.name}\` is no path of a file.`, fix: PATH_FIX });
  report.unique("migration", files, PRODUCT);
}

/** The declaration of a product from the text of `product.md`. */
export function readProduct(text: string): Result<ProductDecl> {
  const report = new Report();
  const kind = kindOf(PRODUCT_FILE, text, report);
  if (kind !== undefined && kind !== "product_roots") report.add("misplaced", whereOfFile(PRODUCT_FILE, "doc_type"), { message: "This file has the kind `product_roots`.", fix: "Begin the file with a block that says `doc_type: product_roots`." });
  const doc = report.failed ? null : readDoc("product_roots", { file: PRODUCT_FILE, text }, report);
  if (doc !== null) checkProduct(doc, report);
  return doc === null || report.failed ? { ok: false, findings: sortFindings(report.findings) } : { ok: true, value: declOf(doc), findings: sortFindings(report.findings) };
}

function declOf({ raw, origin }: Doc<"product_roots">): ProductDecl {
  const { migrations } = raw;
  return {
    id: raw.id, name: null, summary: null, implemented: null, targets: [], uses: raw.uses,
    roots: { specs: raw.roots.specs, generated: null, migrations: null, app: null, tests: null },
    migrations: migrations === undefined ? null : {
      opening: { file: migrations.opening, origin: origin(migrations, "opening") },
      closing: { file: migrations.closing, origin: origin(migrations, "closing") },
    },
    $at: raw.$at,
    at: { id: origin(raw, "id").pointer, implemented: origin(raw, "implemented").pointer, uses: raw.uses.map((_, index) => origin(raw, "uses", index).pointer) },
  };
}
