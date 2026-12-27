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

/**
 * A relative path in the one form that every reader (TypeScript, Node, vitest) takes for the same file: names of letters, digits, `_`, `.`
 * and `-`, with one `/` between them. The check looks up only such a path and refuses every other one, so that it needs no reader of its own.
 */
export const isPlainPath = (name: string): boolean => /^\.{1,2}\/(?:[\w.-]+\/)*[\w.-]*$/.test(name);

/** The form of the other names that the check reads: `node:<name>`, or the name of a package and a path inside it. */
export const isPlainName = (name: string): boolean => /^(?:node:|@?[A-Za-z0-9])[\w./-]*$/.test(name);

/** Whether the name has a part `.` or `..`, which leads out of the package that the name starts with. */
export const hasDotPart = (name: string): boolean => name.split("/").some((part) => part === "." || part === "..");

const PACKAGE = /^((?:@[\w.-]+\/)?[\w.-]+)(?:\/[\w./-]*)?$/;

/** Whether a name that is no relative path is a part of Node, written `node:<name>`, or a listed package or a path inside it. */
export const isOutsideName = (name: string, packages: ReadonlySet<string>): boolean => {
  if (name.startsWith("node:")) return isBuiltin(name);
  const owner = PACKAGE.exec(name)?.[1];
  return owner !== undefined && packages.has(owner) && !hasDotPart(name);
};
