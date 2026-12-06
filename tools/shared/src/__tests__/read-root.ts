import { readFileSync } from "node:fs";

/** The text of a file of the repository, by its path from the root (test support). */
export const readRoot = (path: string): string => readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");

/** A JSON file of the repository, still untyped: callers parse it with a schema. */
export const readRootJson = (path: string): unknown => JSON.parse(readRoot(path));
