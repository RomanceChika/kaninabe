import { nodeIo } from "./node-io.ts";
import { main } from "./main.ts";

process.exitCode = main(process.argv.slice(2), nodeIo());
