import { main } from "./main.ts";
import { realSys } from "./node-io.ts";

process.exitCode = main(process.argv.slice(2), realSys(process.cwd()), console.log);
