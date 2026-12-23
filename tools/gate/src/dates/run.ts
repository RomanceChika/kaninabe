import { report, guarded } from "../commands.ts";
import type { TreeEntry } from "../git-read/parse.ts";
import type { GitRead, Result } from "../git-read/reader.ts";
import type { Io } from "../main.ts";
import { NAMED, TABLE, datesFindings, isTarget } from "./judge.ts";

const need = <T>(result: Result<T>): T => {
  if (result.kind !== "ok") throw new Error(`a read of git failed (${result.kind})`);
  return result.value;
};

/** The text of a tracked file, or undefined: a link, a submodule, bytes that are not strict UTF-8, or a NUL. */
const textOf = (entry: TreeEntry, git: GitRead): string | undefined => {
  if (entry.mode !== "100644" && entry.mode !== "100755") return undefined;
  const bytes = need(git.blobBytes(entry.object));
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    return text.includes("\0") ? undefined : text;
  } catch {
    return undefined;
  }
};

/** `gate dates`: reads the tracked files of the HEAD commit; the two design files that are not tracked are not text. */
export const datesRun = (io: Io, git: GitRead): number =>
  guarded(io, () => {
    const head = need(git.headCommit());
    if (head === null) throw new Error("there is no commit at HEAD");
    const files = new Map<string, string | undefined>(NAMED.map((name) => [name, undefined]));
    for (const entry of need(git.treeListing(head))) if (isTarget(entry.path) || entry.path === TABLE) files.set(entry.path, textOf(entry, git));
    return report("dates", datesFindings(files), io);
  });
