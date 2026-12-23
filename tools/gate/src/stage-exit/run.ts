import { guarded, report } from "../commands.ts";
import type { Io } from "../main.ts";
import { jsonOf } from "../read-json.ts";
import { exitFindings } from "./judge.ts";
import { exitListSchema, exitRecordSchema } from "./schema.ts";

/** `gate stage exit <list> <record>`: both files are read before anything is judged. */
export const stageExitRun = (listPath: string, recordPath: string, io: Io): number =>
  guarded(io, () => {
    const list = exitListSchema.parse(jsonOf(io, listPath));
    const record = exitRecordSchema.parse(jsonOf(io, recordPath));
    return report("stage exit", exitFindings(list, record), io);
  });
