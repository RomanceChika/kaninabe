import { readFileSync } from "node:fs";
import { z } from "zod";

/** The text of a file of the repository, by its path from the root (test support). */
export const readRoot = (path: string): string => readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");

/** A JSON file of the repository, still untyped: callers parse it with a schema. */
export const readRootJson = (path: string): unknown => JSON.parse(readRoot(path));

const packageSchema = z.looseObject({ scripts: z.record(z.string(), z.string()) });

/** The text of a package.json that has scripts, read with a schema (the keys it does not name stay). */
export const parsePackage = (text: string): z.infer<typeof packageSchema> => packageSchema.parse(JSON.parse(text));
