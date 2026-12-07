/** One path segment against one glob segment: `*` stands for any run of characters inside the segment. */
const segmentMatches = (glob: string, segment: string): boolean =>
  new RegExp(`^${glob.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*")}$`).test(segment);

const walk = (glob: readonly string[], path: readonly string[]): boolean => {
  const [head, ...rest] = glob;
  if (head === undefined) return path.length === 0;
  if (head === "**") return rest.length === 0 ? path.length > 0 : walk(rest, path) || (path.length > 0 && walk(glob, path.slice(1)));
  const [first, ...others] = path;
  return first !== undefined && segmentMatches(head, first) && walk(rest, others);
};

/**
 * A path against a glob, whole (brief S0-2a, 4.2). `*` stays inside one segment. `**` between segments stands for zero
 * or more whole segments; a trailing `/**` stands for one or more, so `dir/**` never matches `dir` itself.
 */
export const globMatches = (glob: string, path: string): boolean => walk(glob.split("/"), path.split("/"));

/** A test path, in any tree: a `__tests__` segment, or a file name of the form `*.test.*` or `*.spec.*`. */
export const isTestPath = (path: string): boolean =>
  path.split("/").includes("__tests__") || /\.(test|spec)\./.test(path.slice(path.lastIndexOf("/") + 1));
