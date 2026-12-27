import { isBuiltin } from "node:module";
import { z } from "zod";

const versions = z.record(z.string(), z.string()).default({});
const packageSchema = z.object({ dependencies: versions, devDependencies: versions, optionalDependencies: versions });

/** A version, as the list writes it. What the list takes from a directory, an address or under another name is written in another form. */
const VERSION = /^[\^~]?\d+\.\d+\.\d+$/;

/** The packages that a module may name: those that the root `package.json` lists, in every list that names them, with a version. This reads the list alone, not what is installed under a name. */
export const packagesOf = (text: string): ReadonlySet<string> => {
  const { dependencies, devDependencies, optionalDependencies } = packageSchema.parse(JSON.parse(text));
  const listed = [dependencies, devDependencies, optionalDependencies].flatMap((list) => Object.entries(list));
  const other = new Set(listed.filter(([, version]) => !VERSION.test(version)).map(([name]) => name));
  return new Set(listed.map(([name]) => name).filter((name) => !other.has(name)));
};

/** A path that starts at the directory of the file. */
export const isRelative = (name: string): boolean => /^\.{1,2}(?:\/|$)/.test(name);

/** A name as Node reads a URL: without the spaces before it and the tabs and line ends in it, without what follows `?` or `#`, and with `%xx` as its character. */
const decoded = (name: string): string =>
  name.replace(/^[\0- ]+|[\t\n\r]/g, "").replace(/[?#].*$/s, "").replace(/%([0-9a-f]{2})/gi, (_all, code: string) => String.fromCharCode(Number.parseInt(code, 16)));

/** A name as TypeScript reads it: character by character, `\` as `/`. */
export const asWritten = (name: string): string => name.replaceAll("\\", "/");

/** The paths that a name stands for: as TypeScript reads it, and as Node reads it (a URL). */
export const readingsOf = (name: string): readonly string[] => [...new Set([asWritten(name), decoded(asWritten(name))])];

/** Whether the name is a path from the root of the machine or a URL: what it leads to is not said by the repository. */
export const isAbsolute = (name: string): boolean => name.startsWith("/") || (/^[a-z][a-z0-9+.-]*:/i.test(name) && !name.startsWith("node:"));

/** Whether the name has a part `.` or `..`, which leads out of the package that the name starts with. */
export const hasDotPart = (name: string): boolean => name.split("/").some((part) => part === "." || part === "..");

const PACKAGE = /^((?:@[\w.-]+\/)?[\w.-]+)(?:\/[\w./-]*)?$/;

/** Whether a name that is no relative path is a part of Node, written `node:<name>`, or a listed package or a path inside it. */
export const isOutsideName = (name: string, packages: ReadonlySet<string>): boolean => {
  if (name.startsWith("node:")) return isBuiltin(name);
  const owner = PACKAGE.exec(name)?.[1];
  return owner !== undefined && packages.has(owner) && !hasDotPart(name);
};
