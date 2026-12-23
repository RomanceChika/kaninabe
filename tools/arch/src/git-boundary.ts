import { gitBoundaryRows } from "../../git-boundaries.table.ts";
import { finding } from "./finding.ts";
import type { Finding, Snapshot } from "./finding.ts";
import { readImports } from "./imports.ts";
import type { ImportRef } from "./imports.ts";

const violation = (path: string, message: string): Finding => finding("tools-git-boundary", path, message);

const directProcessRef = (ref: ImportRef): boolean =>
  ref.kind !== "require" && (ref.specifier === "child_process" || ref.specifier === "node:child_process");

/** The findings of the table itself: a path that is declared twice, is not tracked, or is missing from the snapshot. Returns them with the declared paths. */
const tableFindings = (files: Snapshot, paths: readonly string[]): { declared: Set<string>; found: Finding[] } => {
  const tracked = new Set(paths);
  const declared = new Set<string>();
  const found: Finding[] = [];
  for (const { path } of gitBoundaryRows) {
    if (declared.has(path)) {
      found.push(violation(path, "duplicate path in tools/git-boundaries.table.ts"));
      continue;
    }
    declared.add(path);
    if (!tracked.has(path)) found.push(violation(path, "the declared git boundary is not tracked"));
    else if (files[path] === undefined) found.push(violation(path, "the declared git boundary is missing from the snapshot"));
  }
  return { declared, found };
};

/** ARCH-0004 gives both kinds of adapter the same exact-path exemption. */
export const gitBoundaryFindings = (files: Snapshot, paths: readonly string[], sourcePattern: RegExp): Finding[] => {
  const { declared, found } = tableFindings(files, paths);
  for (const [path, source] of Object.entries(files)) {
    if (!path.startsWith("tools/") || !sourcePattern.test(path) || path.includes("/__tests__/") || declared.has(path)) continue;
    if (readImports(source, path).some(directProcessRef)) {
      found.push(violation(path, "move the direct reference to child_process into a declared process adapter"));
    }
  }
  return found;
};
