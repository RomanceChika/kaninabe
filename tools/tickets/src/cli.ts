import { filesUnder } from "./files.ts";
import { main } from "./main.ts";

process.exitCode = await main(process.argv.slice(2), {
  files: filesUnder(process.cwd()),
  out: (line) => process.stdout.write(`${line}\n`),
  err: (line) => process.stderr.write(`${line}\n`),
});
