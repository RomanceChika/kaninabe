import type { Architecture } from "../../shared/src/schemas.ts";
import { finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { globMatches } from "./glob.ts";
import type { ScopeInput } from "./input.ts";
import { securityFixFindings } from "./security-fix.ts";

/** The names of the files from which npm takes settings, a lockfile, an install step or the list of a package by itself, in lower case (ST-219). This repository keeps none of them. */
export const NPM_FILES: readonly string[] = Object.freeze([".npmrc", "npmrc", "npm-shrinkwrap.json", "yarn.lock", "binding.gyp", ".npmignore"]);
/** The folder that npm writes and runs programs from; nothing under a folder of this name is kept in the repository. */
const NPM_FOLDER = "node_modules";

/** A name as a file system that does not tell letter cases or compatible characters apart reads it (the same folding as `foldFileName` of `deps:check:offline`). */
const folded = (name: string): string => name.normalize("NFKC").toLowerCase().normalize("NFKC");

/** The names in the path alone decide, whatever the place. */
const isNpmFile = (path: string): boolean => {
  const names = path.split("/").map(folded);
  return names.includes(NPM_FOLDER) || NPM_FILES.some((name) => name === names.at(-1));
};

const frozenFindings = (paths: readonly string[], architecture: Architecture): Finding[] => {
  const { allow, allowRootFiles } = architecture.gate.freeze;
  const allowed = (path: string): boolean => allowRootFiles.includes(path) || allow.some((glob) => globMatches(glob, path));
  return paths.filter((p) => !allowed(p)).map((p) => finding("frozen-path", p, `${p} is not on the allowlist of the freeze`));
};

/**
 * `gate freeze`: a PR may change only paths on the allowlist of `architecture.json`; a frozen path needs the one
 * exception kind, `frozen-security-fix`, with two reviewer lines and a test path (brief S0-2a, 4.2). A file of
 * `NPM_FILES` and a path with a `node_modules` folder are refused in every place and for every kind, before the kind is looked at (ST-219).
 */
export const freeze = (input: ScopeInput, architecture: Architecture): Finding[] => {
  const npm = input.paths.filter(isNpmFile).map((p) => finding("npm-file", p, `${p} is a file that npm reads by itself; no PR may change one`));
  const rest = input.kind === "frozen-security-fix" ? securityFixFindings(input) : frozenFindings(input.paths.filter((p) => !isNpmFile(p)), architecture);
  return [...npm, ...rest];
};
