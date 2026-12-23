import path from "node:path";
import { gitReader, type GitRead } from "../git-read/reader.ts";
import { checked } from "./outcome.ts";
import type { Local } from "./local.ts";

const NO_PAIR = { source: "", hidden: Buffer.alloc(0) };

/** A rule file is acceptable when it is a tracked `.gitignore` of the folder of the file hidden, or above it. */
const sourceFits = (source: string, hidden: string): boolean => {
  const segments = source.split("/");
  if (source === "" || source.startsWith("/") || segments.includes("..") || segments.at(-1) !== ".gitignore") return false;
  const folder = path.posix.dirname(source) === "." ? "" : path.posix.dirname(source);
  const own = path.posix.dirname(hidden) === "." ? "" : path.posix.dirname(hidden);
  return folder === "" || own === folder || own.startsWith(`${folder}/`);
};

/** c: every file that an ignore rule hides is hidden by a tracked `.gitignore` (4.4 c). */
const hiddenAreCommitted = (git: GitRead): boolean => {
  const files = checked(git.ignoredFiles());
  if (files === undefined) return false;
  if (files.length === 0) return true;
  const pairs = checked(git.ignoreSource(files));
  if (pairs === undefined) return false;
  const tracked = new Map<string, boolean>();
  return files.every((file, i) => {
    const [{ source: name, hidden } = NO_PAIR] = pairs.slice(i, i + 1);
    if (!hidden.equals(file) || !sourceFits(name, file.toString("utf8"))) return false;
    if (!tracked.has(name)) tracked.set(name, checked(git.trackedCheck(name)) === true);
    return tracked.get(name) === true;
  });
};

/**
 * The work tree is clean (ST-26, 4.4): no tracked file differs (a, with the attributes of the work tree), no entry is marked to hide a change (b), and
 * no file is hidden by an ignore rule that is not in a tracked `.gitignore` (c). The first failure decides.
 */
export const isClean = (local: Local, git = gitReader(local)): boolean => {
  if (checked(git.worktreeStatus()) !== false) return false;
  const flags = checked(git.indexFlags());
  return flags !== undefined && flags.every(flag => /^[A-RT-Z]$/.test(flag)) && hiddenAreCommitted(git);
};
