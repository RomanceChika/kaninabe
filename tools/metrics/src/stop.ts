import { z } from "zod";
import type { Dates } from "../../shared/src/schemas.ts";
import { instant } from "./wip.ts";

const prSchema = z.strictObject({ number: z.number().int().positive(), mergedAt: instant, boundaries: z.array(z.number().int()).min(1) });

const recordSchema = z
  .strictObject({ at: instant, pointsStages0and1: z.number().nonnegative(), checkpointBMet: z.boolean(), contractPrs: z.array(prSchema) })
  .superRefine(({ at, contractPrs }, ctx) => {
    const numbers = new Set<number>();
    for (const p of contractPrs) {
      if (numbers.has(p.number) || p.mergedAt > at || new Set(p.boundaries).size !== p.boundaries.length) ctx.addIssue({ code: "custom", message: "a repeated number or boundary, or a merge after the record" });
      numbers.add(p.number);
    }
  });

export type StopRecord = z.infer<typeof recordSchema>;

/** The recorded measurements from their JSON text, or nothing when they are not of the agreed form. */
export const parseRecord = (text: string): StopRecord | undefined => {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return undefined;
  }
  const parsed = recordSchema.safeParse(json);
  return parsed.success ? parsed.data : undefined;
};

const DAY = 86_400_000;

/** The calendar day of an instant at the offset of the table (`+09:00`), as a number of days (a text of the day would not compare past the year 9999). */
const dayAt = (ms: number, offset: string): number => {
  const minutes = Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4));
  return Math.floor((ms + (offset.startsWith("-") ? -minutes : minutes) * 60_000) / DAY);
};

/** One row for each stop value of the table that the record meets: `rule`, or `stop-boundary <section>` for each boundary. A date that is not set is not judged. */
export const stopRows = (record: StopRecord, { stop, offset }: Pick<Dates, "stop" | "offset">): string[] => {
  const rows: string[] = [];
  if (record.pointsStages0and1 > stop.pointsStages0and1) rows.push("stop-points");
  if (stop.checkpointBNotMetBy !== null && !record.checkpointBMet && dayAt(record.at, offset) > Date.parse(stop.checkpointBNotMetBy) / DAY) rows.push("stop-checkpoint-b");
  const { windowDays, maxMergedContractPrs, sameBoundaryChanges } = stop.interfaceChange;
  const merged = record.contractPrs.map((p) => p.mergedAt);
  if (merged.some((from) => merged.filter((t) => t >= from && t - from < windowDays * DAY).length > maxMergedContractPrs)) rows.push("stop-contract-prs");
  const changes = new Map<number, number>();
  for (const b of record.contractPrs.flatMap((p) => p.boundaries)) changes.set(b, (changes.get(b) ?? 0) + 1);
  for (const [boundary, count] of [...changes].sort((a, b) => a[0] - b[0])) if (count >= sameBoundaryChanges) rows.push(`stop-boundary ${boundary}`);
  return rows;
};
