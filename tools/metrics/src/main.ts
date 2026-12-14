import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { CAUSES, recordSchema } from "../../gate/src/record.ts";
import type { Handlers } from "../../shared/src/commands.ts";
import { matchCommand, usageLines } from "../../shared/src/commands.ts";
import { commands } from "./commands.table.ts";
import { leadTimes, workTree } from "./history.ts";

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

const report = (root: string, ids: readonly string[], io: Io): number => {
  const leadTime = leadTimes(root);
  const lines: string[] = [];
  const total: Counts = {};
  const over: string[] = [];
  for (const id of ids) {
    const text = readFileSync(path.join(root, "records", `${id}.json`), "utf8");
    const record = recordSchema.parse(JSON.parse(text));
    if (record.id !== id || (record.unit ?? id) !== id) return stop(io, "record id or unit differs from its file name");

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
    const exceeded = versions.size > 3 || full > 3;
    if (exceeded) over.push(id);
    lines.push(`${id} brief-versions ${versions.size} full-rounds ${full} lead-time ${leadTime(id)} over-target ${exceeded ? "yes" : "no"} causes ${causes(counts)}`);
  }
  lines.push(`total causes ${causes(total)}`, `over-target ${over.join(" ") || "none"}`);
  io.out(`${lines.join("\n")}\n`);
  return 0;
};

const handlers = (io: Io): Handlers<typeof commands> => ({
  "": ([, unit, ...rest]) => {
    if (rest.length) return stop(io, "--unit may be given only once");
    const root = workTree(io.cwd);
    if (!root) return stop(io, "cannot find the git work tree");
    try {
      const ids = recordIds(root).filter((id) => unit === undefined || id === unit);
      if (unit !== undefined && !ids.length) return stop(io, "no record for the requested unit");
      return report(root, ids, io);
    } catch {
      // JSON and schema errors can contain record contents.
      return stop(io, "cannot read or validate the records");
    }
  },
});

export const main = (argv: readonly string[], io: Io): number => {
  const matched = matchCommand(commands, argv);
  if (matched === undefined) {
    io.out(`${usageLines("metrics", commands).join("\n")}\n`);
    return 2;
  }
  return handlers(io)[matched.row.name](matched.rest);
};
