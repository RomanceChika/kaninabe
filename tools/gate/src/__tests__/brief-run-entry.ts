import { briefRun } from "../brief-run/run.ts";
import { nodeIo } from "../node-io.ts";
import { realLocal } from "../local-pass/local.ts";

process.exitCode = await briefRun(process.argv.slice(3), realLocal(process.cwd(), process.env), nodeIo(process.cwd()));
