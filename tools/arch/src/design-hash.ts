import { createHash } from "node:crypto";
import { finding } from "./finding.ts";
import type { Finding, Snapshot } from "./finding.ts";

const LIST = "arch/v3/design-files.sha256";
const DIR = "arch/v3/";
const LINE = /^([0-9a-f]{64}) {2}(\S+)$/;
/** What reading a file as UTF-8 puts in place of a byte that is not UTF-8: a text without it has the bytes of its file. */
const REPLACEMENT = "\uFFFD";

/** The sha256 of a text as `sha256sum` prints it (the text is what the file holds, read as UTF-8). */
const sha256 = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");

/** The lines of the list: a final line feed ends the last line and does not start another one. */
const linesOf = (text: string): string[] => (text.endsWith("\n") ? text.slice(0, -1) : text).split("\n");

const named = (report: (message: string) => Finding, name: string, hash: string, files: Snapshot, paths: readonly string[]): Finding[] => {
  const text = files[`${DIR}${name}`];
  if (!paths.includes(`${DIR}${name}`) || text === undefined) return [report(`${name} is not a tracked file of arch/v3`)];
  if (text.includes(REPLACEMENT)) return [report(`${name} holds U+FFFD or bytes that are not UTF-8, so its sha256 cannot be checked from the snapshot`)];
  return sha256(text) === hash ? [] : [report(`${name} has another sha256 than the list says`)];
};

/**
 * The check `design-hash` (brief ST-124): every line of `arch/v3/design-files.sha256` is `<64 hex digits>  <file name>` and says the
 * sha256 of a tracked file of `arch/v3/`; a name with a `/` or a `..`, a file that is not tracked, a file named twice and a file whose text holds U+FFFD (its bytes cannot be hashed from the text) are findings.
 * A snapshot that has no list gets no finding. Reads nothing but the list and the files it names.
 */
export const designHashFindings = (files: Snapshot, paths: readonly string[]): Finding[] => {
  const list = files[LIST];
  if (list === undefined) return [];
  const report = (message: string): Finding => finding("design-hash", LIST, message);
  const seen = new Set<string>();
  return linesOf(list).flatMap((text, index) => {
    const match = LINE.exec(text);
    if (match === null) return [report(`line ${index + 1} is not "<64 hex digits>  <file name>"`)];
    const [, hash = "", name = ""] = match;
    if (name.includes("/") || name.includes("..")) return [report(`${name} is a path, not a file name of arch/v3`)];
    if (seen.has(name)) return [report(`${name} is named twice`)];
    seen.add(name);
    return named(report, name, hash, files, paths);
  });
};
