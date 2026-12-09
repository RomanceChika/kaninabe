import path from "node:path";
import { gitStartOrRead } from "./outcome.ts";
import type { Local } from "./local.ts";

const NUL = 0;

/** The fields of a `-z` listing, each ended by a NUL; undefined when the bytes do not end that way. */
const fieldsOrUndefined = (bytes: Buffer): Buffer[] | undefined => {
  const fields: Buffer[] = [];
  let from = 0;
  for (let at = bytes.indexOf(NUL, from); at !== -1; at = bytes.indexOf(NUL, from)) {
    fields.push(bytes.subarray(from, at));
    from = at + 1;
  }
  return from === bytes.length ? fields : undefined;
};

/** b: no entry is assumed unchanged (a lowercase letter) or skipped in the work tree (`S`). Each field is `<letter> <path>`. */
const flagsAreClean = (bytes: Buffer): boolean => {
  const fields = fieldsOrUndefined(bytes);
  if (fields === undefined) return false;
  return fields.every((field) => /^[A-RT-Z] [^]/.test(field.toString("latin1")));
};

/** A rule file is acceptable when it is a tracked `.gitignore` of the folder of the file hidden, or above it. */
const sourceFits = (source: string, hidden: string): boolean => {
  const segments = source.split("/");
  if (source === "" || source.startsWith("/") || segments.includes("..") || segments.at(-1) !== ".gitignore") return false;
  const folder = path.posix.dirname(source) === "." ? "" : path.posix.dirname(source);
  const own = path.posix.dirname(hidden) === "." ? "" : path.posix.dirname(hidden);
  return folder === "" || own === folder || own.startsWith(`${folder}/`);
};

/** c: every file that an ignore rule hides is hidden by a tracked `.gitignore` (4.4 c). */
const hiddenAreCommitted = (local: Local): boolean => {
  const listed = gitStartOrRead(local.gitPlain(["ls-files", "-o", "-i", "-z", "--exclude-standard"]));
  if (listed === undefined) return false;
  const files = fieldsOrUndefined(listed);
  if (files === undefined) return false;
  if (files.length === 0) return true;
  const answer = gitStartOrRead(local.gitPlain(["check-ignore", "-v", "-z", "--stdin"], listed));
  const fields = answer === undefined ? undefined : fieldsOrUndefined(answer);
  if (fields === undefined || fields.length !== files.length * 4) return false;
  const tracked = new Map<string, boolean>();
  return files.every((file, i) => {
    const [source, , , hidden] = fields.slice(4 * i, 4 * i + 4) as [Buffer, Buffer, Buffer, Buffer];
    const name = source.toString("utf8");
    if (!hidden.equals(file) || !sourceFits(name, file.toString("utf8"))) return false;
    if (!tracked.has(name)) tracked.set(name, gitStartOrRead(local.sys.git(["ls-files", "-z", "--error-unmatch", "--", `:(literal)${name}`])) !== undefined);
    return tracked.get(name) as boolean;
  });
};

/**
 * The work tree is clean (ST-26, 4.4): no tracked file differs (a, with the attributes of the work tree), no entry is marked to hide a change (b), and
 * no file is hidden by an ignore rule that is not in a tracked `.gitignore` (c). The first failure decides.
 */
export const isClean = (local: Local): boolean => {
  const status = gitStartOrRead(local.gitPlain(["status", "--porcelain", "-z", "--untracked-files=all"]));
  if (status === undefined || status.length > 0) return false;
  const flags = gitStartOrRead(local.sys.git(["ls-files", "-v", "-z"]));
  return flags !== undefined && flagsAreClean(flags) && hiddenAreCommitted(local);
};
