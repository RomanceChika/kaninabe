import type { Facts } from "./facts.ts";
import { finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { globMatches } from "./glob.ts";
import { stop } from "./load-facts.ts";
import type { Io } from "./main.ts";

/** Where the list is; the gate reads it from the base checkout, and the check before a push from the merge base (ST-114). */
export const CONFIG_LIST = "tools/gate/ai-tool-config.tsv";

/** The rules of the config check, apart from `reviewRuleIds`: the tests of this check hold a red and a silent case of each. */
export const configRuleIds = ["config-round", "config-link"] as const;
type ConfigRuleId = (typeof configRuleIds)[number];
const configFinding = (rule: ConfigRuleId, path: string, message: string): Finding => finding(rule, path, message);

/** The glob and the reason of a row when the row is these two fields, the glob is made of safe parts, and the glob is not already in the list. */
const validRow = (fields: readonly string[], rows: ReadonlyMap<string, string>): readonly [glob: string, reason: string] | undefined => {
  const [glob, reason] = fields;
  if (fields.length !== 2 || !glob || !reason || !/^[A-Za-z0-9._*/-]+$/.test(glob)) return undefined;
  return glob.split("/").some((part) => part === "" || part === "." || part === "..") || rows.has(glob) ? undefined : [glob, reason];
};

/** The reason of each glob of a list's text, in the order of the rows. Keep a literal replacement character in a reason, but refuse invalid bytes (the caller decodes). */
export const parseRows = (text: string | undefined, list: string): Map<string, string> => {
  if (text === undefined) return stop(`${list} is missing or unreadable`);
  if (!text.endsWith("\n") || /[\0\r]/.test(text)) return stop(`${list}: expected LF-terminated rows without CR or NUL`);
  const rows = new Map<string, string>();
  for (const [index, line] of text.slice(0, -1).split("\n").entries()) {
    const row = validRow(line.split("\t"), rows);
    if (row === undefined) return stop(`${list}: invalid or duplicate entry on line ${index + 1}`);
    rows.set(...row);
  }
  return rows;
};

/** The globs of the text of the configuration list. */
export const parseGlobs = (text: string | undefined): Set<string> => new Set(parseRows(text, CONFIG_LIST).keys());

/** Whether a glob lists a path. A file can replace the directory of a trailing /**. */
export const globLists = (glob: string, path: string): boolean =>
  globMatches(glob, path) || (glob.endsWith("/**") && globMatches(glob.slice(0, -3), path));

/** The paths of a net diff that the globs list. */
export const listedPaths = (globs: Iterable<string>, diff: Facts["netDiff"]): Set<string> => {
  const list = [...globs];
  return new Set(diff.map(({ path }) => path).filter((path) => list.some((glob) => globLists(glob, path))));
};

/** Report every listed path even without a readable record. */
export const configPaths = (io: Io, diff: Facts["netDiff"]): Set<string> => {
  const paths = listedPaths(parseGlobs(io.read(CONFIG_LIST, true)), diff);
  for (const path of paths) io.out(`ai-tool-config: ${path}`);
  return paths;
};

/** A link in the head is forbidden anywhere in the net diff, even outside the list. */
export const configLinks = (diff: Facts["netDiff"]): Finding[] =>
  diff.filter(({ mode }) => mode === "120000" || mode === "160000")
    .map(({ path }) => configFinding("config-link", path, "remove the symbolic link or gitlink"));

/** Compare one standing reviewer's declaration as a set, naming both missing and extra paths on a single line. */
export const configRound = (role: string, paths: ReadonlySet<string>, config: readonly string[] = []): Finding[] => {
  const declared = new Set(config);
  const missing = [...paths].filter((path) => !declared.has(path));
  const extra = config.filter((path) => !paths.has(path));
  return missing.length || extra.length
    ? [configFinding("config-round", role, `config is missing ${JSON.stringify(missing)} and has extra paths ${JSON.stringify(extra)}`)]
    : [];
};
