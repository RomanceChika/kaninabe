import { readFileSync } from "node:fs";
import { main } from "./main.ts";

process.exitCode = main(process.argv.slice(2), {
  read: (file) => readFileSync(file, "utf8"),
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
});
