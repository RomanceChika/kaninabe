import { readFileSync } from "node:fs";
import path from "node:path";
import type { Files } from "./ports.ts";

/** The files under a root folder: a file that is not there is `missing`; one that is there but cannot be read is `failed`. */
export const filesUnder = (root: string): Files => ({
  read: (file) => {
    try {
      return { status: "found", text: readFileSync(path.join(root, file), "utf8") };
    } catch (error) {
      return (error as { code?: unknown }).code === "ENOENT" ? { status: "missing" } : { status: "failed" };
    }
  },
});
