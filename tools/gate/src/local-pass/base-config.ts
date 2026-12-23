import { CONFIG_LIST, listedPaths, parseGlobs } from "../ai-tool-config.ts";
import { blobBytes, entryAt, versionOfEntry } from "../collect/facts.ts";
import { UTF8 } from "../collect/git.ts";
import type { ChainFacts } from "../facts.ts";
import type { GitRead } from "../git-read/reader.ts";

const MOST_LIST = 256 * 1024;

/**
 * The paths of the PR's net diff that the list of the merge base names (ST-114). The gate reads the list of the base checkout; the check before a push has
 * the merge base and not the current commit of the base branch, so a list changed on the base branch since is not seen here. A list that is not there, not
 * UTF-8 or not well formed stops the check with the reason the gate gives.
 */
export const baseConfigPaths = (git: GitRead, mergeBase: string, diff: ChainFacts["netDiff"]): Set<string> => {
  const entry = entryAt(git, mergeBase, CONFIG_LIST);
  const version = entry === null ? null : versionOfEntry(git, entry, MOST_LIST);
  const bytes = version === null || typeof version !== "object" ? undefined : blobBytes(git, version.object);
  let text: string | undefined;
  try {
    text = bytes === undefined ? undefined : UTF8.decode(bytes);
  } catch {
    text = undefined;
  }
  return listedPaths(parseGlobs(text), diff);
};
