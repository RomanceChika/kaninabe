/** The parts of a path, split at `/`. */
export const partsOf = (value: string): string[] => value.split("/");

/** A normal relative path: not empty, and no part of it, split at `/`, is empty, `.` or `..` (so it is not absolute and does not end with `/`). */
export const isNormalRelative = (value: string): boolean => partsOf(value).every((part) => part !== "" && part !== "." && part !== "..");

/** Whether a path is inside a root: the parts of the root are the first parts of the path (parts are compared byte for byte). */
export const isInside = (parts: readonly string[], root: readonly string[]): boolean => root.length <= parts.length && root.every((part, index) => part === parts[index]);
