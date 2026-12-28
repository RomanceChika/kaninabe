import { briefRun } from "./brief-run/run.ts";
import { GIT_OUTPUT_LIMIT, pathOf, realSys } from "./collect/sys.ts";
import { realLocal } from "./local-pass/local.ts";
import { doneWhen } from "./done-when/run.ts";
import { main } from "./main.ts";
import { nodeIo } from "./node-io.ts";
import { realHook } from "./pre-commit/hook.ts";

process.exitCode = await main(process.argv.slice(2), nodeIo(process.cwd()), realSys(process.cwd(), GIT_OUTPUT_LIMIT, pathOf(process.env)), realLocal(process.cwd(), process.env), realHook(process.cwd(), process.env), briefRun, doneWhen);
