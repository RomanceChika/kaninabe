import { z } from "zod";

const TIME = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.\d+)?(?:Z|([+-])([01]\d|2[0-3]):([0-5]\d))$/;

/** The instant (milliseconds since the epoch) of an ISO 8601 time with an offset, or undefined when the text has another form or the calendar has no such time (a month 13, a day 30 of February, an hour 24, a leap second). */
export const instantOf = (text: string): number | undefined => {
  const m = TIME.exec(text);
  if (m === null) return undefined;
  const [year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0] = m.slice(1, 7).map(Number);
  const local = new Date(Date.UTC(2000, month - 1, day, hour, minute, second)).setUTCFullYear(year); // 2000 is a leap year: a 29 February of another year carries over and is refused below
  const back = new Date(local);
  const same = [back.getUTCFullYear(), back.getUTCMonth() + 1, back.getUTCDate(), back.getUTCHours(), back.getUTCMinutes(), back.getUTCSeconds()];
  return same.every((v, i) => v === [year, month, day, hour, minute, second][i]) ? local - offsetMinutes(m[7], m[8], m[9]) * 60_000 : undefined;
};

/** The offset of a sign and its hours and minutes, in minutes; no sign is `Z`. */
const offsetMinutes = (sign: string | undefined, hours: string | undefined, minutes: string | undefined): number =>
  sign === undefined ? 0 : (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes));

const now = z.string().refine((v) => instantOf(v) !== undefined, "is not an ISO 8601 time with an offset that the calendar has");

/** The input of `gate stage`: what the caller measures; the rest is read from the base checkout. */
export const stageInputSchema = z.discriminatedUnion("for", [
  z.strictObject({ for: z.literal("pr"), unit: z.string().min(1).refine((v) => !/[\p{Cc}\u2028\u2029]/u.test(v), "has a control character"), now }),
  z.strictObject({ for: z.literal("nightly"), now }),
]);

/** The calendar day (`YYYY-MM-DD`) of an instant at the offset of the table of dates (`+HH:MM` or `-HH:MM`); undefined when the year does not fit in four digits (the day would not compare as text). */
export const dayAt = (instant: number, offset: string): string | undefined => {
  const day = new Date(instant + offsetMinutes(offset.slice(0, 1), offset.slice(1, 3), offset.slice(4, 6)) * 60_000).toISOString().slice(0, 10);
  return /^\d{4}-\d\d-\d\d$/.test(day) ? day : undefined;
};
