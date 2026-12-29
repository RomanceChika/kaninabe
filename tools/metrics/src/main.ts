import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CAUSES, recordSchema } from "../../gate/src/record.ts";
import type { Handlers } from "../../shared/src/commands.ts";
import { matchCommand, splitArguments, usageLines } from "../../shared/src/commands.ts";
import { commands } from "./commands.table.ts";
import { readDates } from "../../shared/src/dates.ts";
import { leadTimes, workTree } from "./history.ts";
import { parseRecord, stopRows } from "./stop.ts";
import { judge, parseList } from "./wip.ts";

/** What `main` does to the outside world: the folder it was started in and the two streams. */
interface Io {
  readonly cwd: string;
  out(text: string): void;
  err(text: string): void;
}

const stop = (io: Io, reason: string): number => {
  io.err(`metrics: ${reason}\n`);
  return 2;
};

const recordIds = (root: string): string[] => {
  const dir = path.join(root, "records");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((file) => file.endsWith(".json")).map((file) => file.slice(0, -5)).sort();
};

type Counts = Partial<Record<(typeof CAUSES)[number], number>>;

const causes = (counts: Counts): string =>
  CAUSES.filter((cause) => counts[cause]).map((cause) => `${cause}=${counts[cause]}`).join(",") || "none";

type StoredRecord = ReturnType<typeof recordSchema.parse>;

/** The rounds that could have the field `from` until ST-245: the clear ones of a brief. */
const following = z.looseObject({ scope: z.literal("brief"), verdict: z.literal("clear"), from: z.string().regex(/^[0-9a-f]{64}$/) });
const isFollowing = (value: unknown): value is object => following.safeParse(value).success;

/** Reads such a round without its `from` and with every other key as it was written; a `from` anywhere else stays, and the schema refuses it. */
const withoutFrom = (_key: string, value: unknown): unknown =>
  isFollowing(value) ? Object.fromEntries(Object.entries(value).filter(([key]) => key !== "from")) : value;

/** The record of a unit, or undefined when its file cannot be read or does not pass the schema. */
const readRecord = (root: string, id: string): StoredRecord | undefined => {
  try {
    return recordSchema.parse(JSON.parse(readFileSync(path.join(root, "records", `${id}.json`), "utf8"), withoutFrom));
  } catch {
    return undefined;
  }
};

/** What the rounds of one record count: its brief versions, its full rounds of reviewer-a, and its causes. The causes are added to `total` as well. */
const tally = (record: StoredRecord, total: Counts): { versions: number; full: number; counts: Counts } => {
  const versions = new Set<string>();
  let full = 0;
  const counts: Counts = {};
  for (const round of record.rounds) {
    if (round.scope === "brief") versions.add(round.brief);
    if (round.scope === "full" && round.role === "reviewer-a") full++;
    for (const cause of CAUSES) {
      const count = round.causes?.[cause];
      if (count === undefined) continue;
      counts[cause] = (counts[cause] ?? 0) + count;
      total[cause] = (total[cause] ?? 0) + count;
    }
  }
  return { versions: versions.size, full, counts };
};

const report = (root: string, ids: readonly string[], io: Io): number => {
  const leadTime = leadTimes(root);
  const lines: string[] = [];
  const total: Counts = {};
  const over: string[] = [];
  for (const id of ids) {
    const record = readRecord(root, id);
    // JSON and schema errors can contain record contents; only the file stem is named.
    if (record === undefined) return stop(io, `cannot read or validate records/${id}.json`);
    if (record.id !== id || (record.unit ?? id) !== id) return stop(io, "record id or unit differs from its file name");

    const { versions, full, counts } = tally(record, total);
    const exceeded = versions > 3 || full > 3;
    if (exceeded) over.push(id);
    lines.push(`${id} brief-versions ${versions} full-rounds ${full} lead-time ${leadTime(id)} over-target ${exceeded ? "yes" : "no"} causes ${causes(counts)}`);
  }
  lines.push(`total causes ${causes(total)}`, `over-target ${over.join(" ") || "none"}`);
  io.out(`${lines.join("\n")}\n`);
  return 0;
};

const readText = (file: string): string | undefined => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
};

const wip = (words: readonly string[], io: Io): number => {
  const [file = "", stage = ""] = words; // `matchCommand` has checked that there are two
  const root = workTree(io.cwd);
  if (!root) return stop(io, "cannot find the git work tree");
  const dates = readDates(readText(path.join(root, "plan/dates.json")));
  if (dates.kind === "refused") return stop(io, "cannot use plan/dates.json");
  const text = readText(path.resolve(io.cwd, file));
  const list = text === undefined ? undefined : parseList(text);
  if (!list) return stop(io, "cannot read the list, or it is not of the agreed form");
  const rows = judge(list, stage, dates.dates.wip);
  if (!rows) return stop(io, "plan/dates.json has no maxOpen for the stage");
  if (rows.length) io.out(`${rows.join("\n")}\n`);
  return rows.length ? 1 : 0;
};

/** The text of a file that is strictly UTF-8, or nothing (the replacement character never stands in for a bad byte). */
const readStrict = (file: string): string | undefined => {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(readFileSync(file));
  } catch {
    return undefined;
  }
};

const stopCommand = (words: readonly string[], io: Io): number => {
  const [file = ""] = words; // `matchCommand` has checked that there is one
  const root = workTree(io.cwd);
  if (!root) return stop(io, "cannot find the git work tree");
  const dates = readDates(readText(path.join(root, "plan/dates.json")));
  if (dates.kind === "refused") return stop(io, "cannot use plan/dates.json");
  const text = readStrict(path.resolve(io.cwd, file));
  const record = text === undefined ? undefined : parseRecord(text);
  if (!record) return stop(io, "cannot read the record, or it is not of the agreed form");
  const rows = stopRows(record, dates.dates);
  io.out(`${[`stop: ${rows.length > 0}`, ...rows].join("\n")}\n`);
  return rows.length ? 1 : 0;
};

const handlers = (io: Io): Handlers<typeof commands> => ({
  "": (words) => {
    const [unit, ...rest] = splitArguments(commands[0], words)?.options.get("--unit") ?? [];
    if (rest.length) return stop(io, "--unit may be given only once");
    const root = workTree(io.cwd);
    if (!root) return stop(io, "cannot find the git work tree");
    let ids: string[];
    try {
      ids = recordIds(root).filter((id) => unit === undefined || id === unit);
    } catch {
      return stop(io, "cannot read the folder records/");
    }
    if (unit !== undefined && !ids.length) return stop(io, "no record for the requested unit");
    return report(root, ids, io);
  },
  wip: (words) => wip(words, io),
  stop: (words) => stopCommand(words, io),
});

/** Runs the command and returns its exit code (`wip` and `stop`: 1 when it names something, 0 when nothing, 2 when it cannot judge; the report prints, 2 with a reason). */
export const main = (argv: readonly string[], io: Io): number => {
  const matched = matchCommand(commands, argv);
  if (matched === undefined) {
    io.out(`${usageLines("metrics", commands).join("\n")}\n`);
    return 2;
  }
  return handlers(io)[matched.row.name](matched.rest);
};
