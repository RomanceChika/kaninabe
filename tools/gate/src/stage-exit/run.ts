import { guarded, reasonOf, report } from "../commands.ts";
import type { Io } from "../main.ts";
import { jsonOf } from "../read-json.ts";
import { exitFindings } from "./judge.ts";
import { exitListSchema, exitRecordSchema } from "./schema.ts";

/** The reason on one line: `reasonOf` folds a line break of a plain error but not the message of a schema error (a key of the file that no schema names is told by its own name), and does not touch the other control characters. A control character is written as an escape. */
const oneLine = (error: unknown): Error =>
  new Error(reasonOf(error).replace(/\p{Cc}/gu, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`));

/** `gate stage exit <list> <record>`: both files are read before anything is judged. */
export const stageExitRun = (listPath: string, recordPath: string, io: Io): number =>
  guarded(io, () => {
    try {
      const list = exitListSchema.parse(jsonOf(io, listPath));
      const record = exitRecordSchema.parse(jsonOf(io, recordPath));
      return report("stage exit", exitFindings(list, record), io);
    } catch (error) {
      throw oneLine(error);
    }
  });
