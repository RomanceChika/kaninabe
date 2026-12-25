import { readFileSync } from "node:fs";
import type { Io } from "./main.ts";

export const nodeIo = (): Io => ({
  read: (file) => readFileSync(file, "utf8"),
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
});
