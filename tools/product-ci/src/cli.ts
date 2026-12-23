import { disk } from "./io.ts";
import { main } from "./main.ts";

process.exitCode = main(process.argv.slice(2), {
  ...disk,
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
});
