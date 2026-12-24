import { z } from "zod";
import { readDates } from "../../../shared/src/dates.ts";
import { guarded, reasonOf, report } from "../commands.ts";
import type { Io } from "../main.ts";
import { exitFindings } from "../stage-exit/judge.ts";
import { exitListSchema, exitRecordSchema } from "../stage-exit/schema.ts";
import { dayAt, instantOf, stageInputSchema } from "./input.ts";
import { stageFindings } from "./judge.ts";

/** Where the base checkout holds the exit list, the record of each stage (one file per stage) and the table of units. */
const LIST = "plan/stage-exit.json";
const recordPath = (stage: string): string => `plan/exit-records/${stage}.json`;
const UNITS = "arch/v3/work-units.json";

const unitsSchema = z.object({ units: z.array(z.object({ id: z.string(), stage: z.number().int().nonnegative() })) });

/** The text of a file, undefined when it is not there; a file that is not UTF-8 is refused (the reading with no strict decoding would put a replacement character in it). */
const textOf = (io: Io, path: string): string | undefined => {
  const text = io.read(path, true);
  if (text === undefined && io.read(path) !== undefined) throw new Error(`${path} is not UTF-8`);
  return text;
};

/** A JSON file of the base checkout, still untyped. */
const jsonOf = (io: Io, path: string): unknown => {
  const text = textOf(io, path);
  if (text === undefined) throw new Error(`${path} is not there`);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${path} is not JSON`);
  }
};

/** Whether the exit of a stage is complete: its record is there and `gate stage exit` names nothing in it. A record of another stage, or of a stage the list does not have, cannot be judged. */
const exitComplete = (io: Io, list: z.infer<typeof exitListSchema>, stage: string): boolean => {
  if (textOf(io, recordPath(stage)) === undefined) return false;
  const record = exitRecordSchema.parse(jsonOf(io, recordPath(stage)));
  if (record.stage !== stage) throw new Error(`${recordPath(stage)} is the record of stage ${record.stage}`);
  return exitFindings(list, record).length === 0;
};

/** The reason on one line: `reasonOf` folds a line break of a plain error but not the message of a schema error (a key of the file that no schema names is told by its own name); a control character is written as an escape. */
const oneLine = (error: unknown): Error =>
  new Error(reasonOf(error).replace(/[\p{Cc}\u2028\u2029]/gu, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`));

/** The unit of the input with its stage, from the table of units: exactly one row. */
const unitOf = (io: Io, id: string): { id: string; stage: number } => {
  const rows = unitsSchema.parse(jsonOf(io, UNITS)).units.filter((u) => u.id === id);
  const [row] = rows;
  if (rows.length !== 1 || row === undefined) throw new Error(`${id} has ${rows.length === 0 ? "no row" : "more than one row"} in ${UNITS}`);
  return row;
};

/** The calendar day of the time of the input at the offset of the table of dates. */
const dayOf = (now: string, offset: string): string => {
  const day = dayAt(Number(instantOf(now)), offset);
  if (day === undefined) throw new Error("the day of the time, at the offset of plan/dates.json, does not have a four-digit year");
  return day;
};

/** `gate stage <input.json>`: the input holds what the caller measures (`for`, the unit of the pull request, now); every other file comes from the base checkout. Only the stages it judges have their records read. */
const judge = (file: string, io: Io): number => {
  const input = stageInputSchema.parse(jsonOf(io, file));
  const read = readDates(textOf(io, "plan/dates.json"));
  if (read.kind === "refused") throw new Error(`plan/dates.json is refused: ${read.reason}`);
  const unit = input.for === "pr" ? unitOf(io, input.unit) : undefined;
  const dues = new Map(input.for === "nightly" ? Object.entries(read.dates.stages).flatMap(([stage, row]) => (row.due === null ? [] : [[stage, row.due] as const])) : []);
  const judged = unit !== undefined ? (unit.stage > 0 ? [String(unit.stage - 1)] : []) : [...dues.keys()];
  const list = exitListSchema.parse(jsonOf(io, LIST));
  const exited = new Set(judged.filter((stage) => exitComplete(io, list, stage)));
  return report("stage", stageFindings({ ...(unit === undefined ? {} : { unit }), day: dayOf(input.now, read.dates.offset), dues, exited }), io);
};

export const stageRun = (file: string, io: Io): number =>
  guarded(io, () => {
    try {
      return judge(file, io);
    } catch (error) {
      throw oneLine(error);
    }
  });
