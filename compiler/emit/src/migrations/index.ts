import type { FileArtifact, SchemaObject, WorkingMigrations } from "@kaninabe/base/artifact";
import type { Finding } from "@kaninabe/base/findings";
import { fileText } from "./file-text.ts";
import type { NamingStrategy } from "./names.ts";
import { assertWhole } from "./order.ts";
import { checkOrder, placeObjects } from "./place.ts";
import { ONCE_GENERATED } from "./report.ts";
import { compareWithWorking } from "./working.ts";

export { objectsOf } from "./file-text.ts";
export { checkHistory } from "./history.ts";
export { declaredNames, type NamingStrategy } from "./names.ts";

/** With a finding there is no file: a set that is not right as a whole is not for a database. */
export function toMigrations(objects: readonly SchemaObject[], strategy: NamingStrategy, working: WorkingMigrations): { readonly files: readonly FileArtifact[]; readonly findings: readonly Finding[] } {
  assertWhole(objects);
  const { placed, findings: unnamed } = placeObjects(objects, strategy.names);
  const isGenerated = working.files.some(({ generated }) => generated);
  // A name that is right for a first generation is a change where a set was generated.
  const told = (findings: readonly Finding[]): readonly Finding[] => findings.map((one) => (isGenerated ? { ...one, fix: ONCE_GENERATED } : one));
  if (unnamed.length > 0) return { files: [], findings: told(unnamed) };
  const files = [...new Set(placed.map(({ name }) => name.file))].sort().map((file): FileArtifact => ({
    kind: "file",
    role: "migration",
    key: file,
    text: fileText(placed.filter(({ name }) => name.file === file).map(({ object }) => object)),
    emitter: "emit/migrations",
  }));
  const findings = [...checkOrder(placed, working), ...compareWithWorking(files, placed, working)];
  return { files: findings.length === 0 ? files : [], findings: told(findings) };
}
