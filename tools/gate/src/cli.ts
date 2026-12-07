import { GIT_OUTPUT_LIMIT, pathOf, realSys } from "./collect/sys.ts";
import { main } from "./main.ts";
import { nodeIo } from "./node-io.ts";

process.exitCode = main(process.argv.slice(2), nodeIo(process.cwd()), realSys(process.cwd(), GIT_OUTPUT_LIMIT, pathOf(process.env)));
