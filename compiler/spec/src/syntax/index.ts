import { checkId, findingsFor, type Finding, type Result } from "@kaninabe/base/findings";
import { Applier } from "./apply.ts";
import { isKindId } from "./kind-ids.ts";
import { PROBLEMS, type Placed } from "./problem.ts";
import { readFrontMatter } from "./read-yaml.ts";
import { defOf } from "./schema.ts";
import type { Infer, KindId, Schema } from "./types.ts";

export type * from "./types.ts";
export { s } from "./schema.ts";
export { defineKind } from "./define-kind.ts";
export { keysOfSchema } from "./keys.ts";
export { at } from "./pointer.ts";

const errorOf = (check: string, file: string, { problem, line, pointer }: Placed): Finding =>
  findingsFor(checkId(check)).error({
    message: line === undefined ? problem.message : `Line ${String(line)}: ${problem.message}`,
    fix: problem.fix,
    at: { file, ...(pointer === undefined ? {} : { pointer }) },
    subject: { kind: "file", id: file },
  });

/** Reads `doc_type` only; null = no front matter. `file` must not be empty. */
export function sniffKind(text: string, file: string): Result<KindId | null> {
  const read = readFrontMatter(text);
  if ("problem" in read) return { ok: false, findings: [errorOf("SYN1", file, read)] };
  if (read.data === null) return { ok: true, value: null, findings: [] };
  const docType = read.data["doc_type"];
  if (isKindId(docType)) return { ok: true, value: docType, findings: [] };
  const problem = { message: "The front matter has no `doc_type` that is a known kind.", fix: "Set `doc_type` to one of the 22 kind ids." };
  return { ok: false, findings: [errorOf("SYN2", file, { problem, pointer: "doc_type" })] };
}

/** The front matter of `text` against `body`. The top-level key `doc_type` belongs to no body and is skipped. `file` must not be empty. */
export function parseWith<B extends Schema<unknown>>(body: B, text: string, file: string): Result<Infer<B>> {
  const def = defOf(body);
  const read = readFrontMatter(text);
  if ("problem" in read) return { ok: false, findings: [errorOf("SYN1", file, read)] };
  if (read.data === null) return { ok: false, findings: [errorOf("SYN1", file, { problem: PROBLEMS.noFrontMatter, line: 1 })] };
  const findings: Finding[] = [];
  const applier = new Applier((check, pointer, message, fix) => findings.push(errorOf(check, file, { problem: { message, fix }, pointer })));
  const { doc_type: _skipped, ...rest } = read.data;
  const value = applier.apply(def, rest, "");
  // Every value that does not fit `body` has been reported.
  const fits = (given: unknown): given is Infer<B> => findings.length === 0;
  return fits(value) ? { ok: true, value, findings } : { ok: false, findings };
}
