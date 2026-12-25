/** A canonical relative path: not empty, no backslash, and no empty, `.` or `..` segment (so no leading or trailing slash and no `//`). A `..` inside a name is legal. */
export const isCanonicalPath = (path: string): boolean => !path.includes("\\") && path.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
