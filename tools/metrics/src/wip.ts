import { z } from "zod";
import type { Dates } from "../../shared/src/schemas.ts";

const TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-](\d{2}):(\d{2}))$/;

/** A real ISO 8601 instant with an offset (a day or hour that `Date` would carry over is refused), as milliseconds. */
export const instant = z.string().transform((text, ctx): number => {
  const m = TIME.exec(text);
  const n = (i: number): number => Number(m?.[i] ?? 0);
  // Date.UTC maps years 0 through 99 to 1900 through 1999, losing the leap day in year 0.
  const day = new Date(0);
  day.setUTCFullYear(n(1), n(2) - 1, n(3));
  const real = m !== null && day.getUTCDate() === n(3) && n(4) <= 23 && n(5) <= 59 && n(6) <= 59 && n(7) <= 23 && n(8) <= 59;
  const ms = real ? Date.parse(text) : NaN;
  if (Number.isNaN(ms)) ctx.addIssue({ code: "custom", message: "not a time with an offset" });
  return ms;
});

const prSchema = z.strictObject({ number: z.number().int().positive(), openedAt: instant, lastActivityAt: instant, externalReview: z.boolean() });

const listSchema = z.strictObject({ at: instant, prs: z.array(prSchema) }).superRefine(({ at, prs }, ctx) => {
  const numbers = new Set<number>();
  for (const p of prs) {
    if (numbers.has(p.number) || p.openedAt > p.lastActivityAt || p.lastActivityAt > at) ctx.addIssue({ code: "custom", message: "a repeated number or times out of order" });
    numbers.add(p.number);
  }
});

export type OpenList = z.infer<typeof listSchema>;
export type Wip = Dates["wip"];

/** The recorded list from its JSON text, or nothing when it is not of the agreed form. */
export const parseList = (text: string): OpenList | undefined => {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return undefined;
  }
  const parsed = listSchema.safeParse(json);
  return parsed.success ? parsed.data : undefined;
};

/** The `rule number` of each limit that the list exceeds (equal passes), or nothing when `stage` has no `maxOpen` of its own. */
export const judge = (list: OpenList, stage: string, limits: Wip): string[] | undefined => {
  const max = Object.hasOwn(limits.maxOpen, stage) ? limits.maxOpen[stage] : undefined;
  if (max === undefined) return undefined;
  const over = (ms: number, limit: number): boolean => ms / 3_600_000 > limit;
  const rows: string[] = [];
  for (const p of list.prs) {
    const open = limits.maxOpenHours[p.externalReview ? "externalReview" : "other"];
    if (over(list.at - p.openedAt, open)) rows.push(`wip-open-hours ${p.number}`);
    if (over(list.at - p.lastActivityAt, limits.maxIdleHours)) rows.push(`wip-idle-hours ${p.number}`);
  }
  if (list.prs.length > max) rows.push(`wip-open-count ${list.prs.length}`);
  return rows;
};
