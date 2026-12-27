import type { FileTree, RelPath } from "@kaninabe/base/artifact";
import type { SubjectRef } from "@kaninabe/base/findings";
import { at, sniffKind, type KindId } from "@kaninabe/spec/syntax";
import { parseDoc, type KINDS, type RawDoc } from "./kinds.ts";
import { PLACEMENTS, PRODUCT_FILE } from "./placements.ts";
import type { Named, Report, Where } from "./report.ts";
import type { Origin, Placement } from "./types.ts";

/** A document that was read. `origin` is the place of a node of it, of a key of the node, or of an item of the list at the key. */
export interface Doc<K extends keyof typeof KINDS> {
  readonly raw: RawDoc<K>;
  readonly file: string;
  readonly origin: (node: { readonly $at: string }, key?: string, index?: number) => Origin;
}
/** A document that stands in the place of its kind. */
export interface Sighting {
  readonly file: string;
  readonly kind: KindId;
}

/** What stands below the root of the specs: the documents that stand in their place, and the kind of every other one, which has its finding. */
export interface Sight {
  readonly documents: readonly Sighting[];
  readonly refused: readonly KindId[];
}

const subjectOfFile = (file: string): SubjectRef => ({ kind: "file", id: file });
export const whereOfFile = (file: string, pointer: string): Where => ({ origin: { file, pointer }, subject: subjectOfFile(file) });

/** The names in the list at a key of a node. */
export const namesAt = <K extends keyof typeof KINDS>({ origin }: Doc<K>, { node, key, names }: { readonly node: { readonly $at: string }; readonly key: string; readonly names: readonly string[] }): readonly Named[] =>
  names.map((name, index) => ({ name, origin: origin(node, key, index) }));

/** One file is one document, and its kind stands in the block at its very start. A second block, or one that stands elsewhere, looks like a document and nobody reads it. */
function checkOneBlock(file: string, text: string, { hasBlock, report }: { readonly hasBlock: boolean; readonly report: Report }): void {
  const lines = text.split(/\r\n?|\n/u);
  const outside = hasBlock ? lines.slice(lines.findIndex((line, index) => index > 0 && /^---\s*$/u.test(line)) + 1) : lines;
  if (outside.some((line) => /^\s*-{3,}(?:\s|$)/u.test(line))) {
    report.add("misplaced", whereOfFile(file, ""), { message: "A line of dashes stands outside of the block at the start of the file, and what follows could be taken for a second document.", fix: "Write `***` for a line in prose, `#` for a heading, and put a second document into a file of its own." });
  }
  // Without the flag `i`: with it, a sign that folds to a letter (U+0345) would be taken for one.
  if (outside.some((line) => /^[^\p{L}\p{N}]*[Dd][Oo][Cc][-_ ]?[Tt][Yy][Pp][Ee][^\p{L}\p{N}]*:/u.test(line))) {
    report.add("misplaced", whereOfFile(file, ""), { message: "A `doc_type` stands outside of the block at the start of the file, and nobody reads it.", fix: "Put the document into a file of its own, with the block at the very start." });
  }
}

/** The kind that the block at the start of a file names: null for prose, undefined and findings for a file that cannot be read as one document. */
export function kindOf(file: string, text: string, report: Report): KindId | null | undefined {
  const sniffed = sniffKind(text, file);
  report.take(sniffed.findings);
  if (!sniffed.ok) return undefined;
  checkOneBlock(file, text, { hasBlock: sniffed.value !== null, report });
  return sniffed.value;
}

/** One document with its keys, or null and findings. */
export function readDoc<K extends keyof typeof KINDS>(kind: K, { file, text }: { readonly file: string; readonly text: string }, report: Report): Doc<K> | null {
  const parsed = parseDoc(kind, text, file);
  report.take(parsed.findings);
  return parsed.ok ? { raw: parsed.value, file, origin: (node, key, index) => ({ file, pointer: at(node, key, index) }) } : null;
}
/** Two paths of which one is the other, or a directory above it. */
const overlap = (a: string, b: string): boolean => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);

/** Every file below `root`, looked at once. What stands there and would be read by nobody is a finding. `reportFor` gives the report of the group that a path, or a document of a kind, belongs to. */
export function sight(root: RelPath, tree: FileTree, reportFor: (path: string, kind?: KindId) => Report): Sight {
  for (const { path, reason } of tree.unreadable.filter((row) => overlap(row.path, root))) {
    reportFor(path).add("missing", whereOfFile(path, ""), { message: `\`${path}\` cannot be read: ${reason}`, fix: "Make it readable." });
  }
  const met = tree.list(root).map((file) => sightingOf({ file, text: tree.read(file) }, placementOf(root, file), (kind) => reportFor(file, kind)));
  return { documents: met.filter((one) => one !== null && typeof one !== "string"), refused: met.filter((one) => typeof one === "string") };
}

const placementOf = (root: RelPath, file: string): Placement | undefined => PLACEMENTS.find(({ shape, paths }) => shape === "dir" && paths.some((path) => file.startsWith(`${root}/${path}/`)));

function sightingOf({ file, text }: { readonly file: string; readonly text: string | null }, placement: Placement | undefined, reportFor: (kind?: KindId) => Report): Sighting | KindId | null {
  const report = reportFor();
  if (!file.endsWith(".md")) {
    report.add("misplaced", whereOfFile(file, ""), { message: "Only a file with the ending `.md` is read here.", fix: `Move the file out of the directory of the specs, which \`roots.specs\` of ${PRODUCT_FILE} names.` });
    return null;
  }
  if (text === null) {
    report.add("missing", whereOfFile(file, ""), { message: `\`${file}\` is listed and cannot be read.`, fix: "Make it readable." });
    return null;
  }
  const kind = kindOf(file, text, report);
  if (kind === null || kind === undefined) return null;
  const where = whereOfFile(file, "doc_type");
  // A document that belongs to a group and stands elsewhere is missing there: the group is not whole, so the finding is one of the group.
  const own = reportFor(kind);
  if (placement?.kinds.includes(kind) === true) return { file, kind };
  if (PLACEMENTS.some(({ kinds }) => kinds.includes(kind))) own.add("misplaced", where, { message: `No document of the kind \`${kind}\` is read from this place.`, fix: "Move the document to the place of its kind, or correct `doc_type`." });
  else own.add("unsupported", where, { message: `A document of the kind \`${kind}\` is not supported in this version.`, fix: "Remove it: nothing would read it." });
  return kind;
}
