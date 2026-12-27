import type { BaseRevision, WorkingMigrations } from "@kaninabe/base/artifact";
import type { Finding } from "@kaninabe/base/findings";
import { numberOf } from "./names.ts";
import { ONCE_GENERATED, report } from "./report.ts";

/** What the base revision has may already be in a database: it stays as it is, and what is new comes after all of it. */
export function checkHistory(working: WorkingMigrations, base: BaseRevision): readonly Finding[] {
  if (base.state === "unavailable") return [report("MG5", { file: "product.md", message: `The base revision cannot be read: ${base.reason}`, fix: "Name a revision that can be read, and fetch it." })];
  const last = base.files.map(({ name }) => name).sort().at(-1) ?? "";
  const isKept = (file: string): boolean => base.files.some(({ name }) => name === file);
  return [
    ...base.files.filter(({ name, sha256 }) => !working.files.some((file) => file.name === name && file.sha256 === sha256)).map(({ name }) =>
      report("MG4", { file: name, message: `This migration of ${base.ref} was changed, renamed or deleted.`, fix: ONCE_GENERATED })),
    ...working.files.filter(({ name }) => !isKept(name) && (name <= last || numberOf(name) <= numberOf(last))).map(({ name }) =>
      report("MG2", { file: name, message: `This new migration does not come after ${last}, which ${base.ref} has.`, fix: ONCE_GENERATED })),
  ];
}
