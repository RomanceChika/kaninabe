import { lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { CARRY_LIST, carryListSchema, within, type CarryPart } from "../../../gate/src/carry/list.ts";

/** Runs `read`; a file that cannot be read gives `fallback`, and the caller then leaves the file to the lint. */
const safe = <T>(read: () => T, fallback: T): T => {
  try {
    return read();
  } catch {
    return fallback;
  }
};

/** The regular files under `dir` (relative to `root`, posix); a symlink is never followed and never listed. */
const filesUnder = (root: string, rel: string): string[] => {
  const kind = safe(() => {
    const stat = lstatSync(path.join(root, rel));
    return stat.isFile() ? "file" : stat.isDirectory() ? "directory" : "other";
  }, "other");
  const names = kind === "directory" ? safe(() => readdirSync(path.join(root, rel)), []) : [];
  return kind === "file" ? [rel] : names.flatMap((name) => filesUnder(root, `${rel}/${name}`));
};

/** The file of `rel` when it is a regular file reached with no symlink on the way, and its executable bit and bytes. */
const plainFile = (root: string, rel: string): { exec: number; bytes: Buffer } | undefined =>
  safe(() => {
    const full = path.join(root, rel);
    const stat = lstatSync(full);
    if (!stat.isFile() || realpathSync(full) !== path.join(realpathSync(root), rel)) return undefined;
    return { exec: stat.mode & 0o111, bytes: readFileSync(full) };
  }, undefined);

const sourceOf = (file: string, part: CarryPart): string => (file === part.to ? part.from : `${part.from}${file.slice(part.to.length)}`);

const sameAsSource = (root: string, file: string, part: CarryPart): boolean => {
  const moved = plainFile(root, file);
  const source = plainFile(root, sourceOf(file, part));
  return moved !== undefined && source !== undefined && moved.exec === source.exec && moved.bytes.equals(source.bytes);
};

/**
 * The files of the destinations of the carry list that the lint does not read (ST-144): a file under exactly one part's `to` whose source under `from`
 * is a regular file with the same bytes and the same executable bit. Anything that cannot be decided is left out, so the lint reads it.
 */
export const carriedFiles = (root: string): readonly string[] => {
  const parsed = safe(() => carryListSchema.safeParse(JSON.parse(readFileSync(path.join(root, CARRY_LIST), "utf8"))), undefined);
  if (!parsed?.success) return [];
  const parts = parsed.data.moves.flatMap((move) => move.parts);
  const candidates = new Set(parts.flatMap((part) => filesUnder(root, part.to)));
  const named: string[] = [];
  for (const file of candidates) {
    const [only, ...others] = parts.filter((part) => within(file, part.to));
    if (only !== undefined && others.length === 0 && sameAsSource(root, file, only)) named.push(file);
  }
  return named.sort();
};

/** A path as a glob that names only itself: every character that is not a plain one is escaped. */
export const literal = (file: string): string => file.replace(/[^A-Za-z0-9_/.-]/g, "\\$&");
