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

/** The glob of a row of the list when the row is one glob and one reason, the glob is made of safe parts, and the glob is not already in the list. */
const validGlob = (fields: readonly string[], globs: ReadonlySet<string>): string | undefined => {
  const [glob, reason] = fields;
  const valid = fields.length === 2 && !!glob && !!reason && /^[A-Za-z0-9._*/-]+$/.test(glob) &&
    !glob.split("/").some((part) => part === "" || part === "." || part === "..") && !globs.has(glob);
  return valid ? glob : undefined;
};

/** The globs of a list's text. Keep a literal replacement character in a reason, but refuse invalid bytes (the caller decodes). */
export const parseGlobs = (text: string | undefined): Set<string> => {
  if (text === undefined) return stop(`${CONFIG_LIST} is missing or unreadable`);
  if (!text.endsWith("\n") || /[\0\r]/.test(text)) return stop(`${CONFIG_LIST}: expected LF-terminated rows without CR or NUL`);
  const globs = new Set<string>();
  for (const [index, line] of text.slice(0, -1).split("\n").entries()) {
    const fields = line.split("\t");
    const glob = validGlob(fields, globs);
    if (glob === undefined) return stop(`${CONFIG_LIST}: invalid or duplicate entry on line ${index + 1}`);
    globs.add(glob);
  }
  return globs;
};

/** The paths of a net diff that the globs list. A file can replace the directory of a trailing /**. */
export const listedPaths = (globs: Iterable<string>, diff: Facts["netDiff"]): Set<string> => {
  const list = [...globs];
  const paths = new Set<string>();
  for (const { path } of diff) {
    if (list.some((glob) => globMatches(glob, path) || (glob.endsWith("/**") && globMatches(glob.slice(0, -3), path)))) paths.add(path);
  }
  return paths;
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
