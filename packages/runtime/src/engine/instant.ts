// ISO 8601 date-times, read without loss: `Date` holds milliseconds only, so the digits of the second are counted apart.

// The closed form: whole seconds, at most the six digits that PostgreSQL keeps, and a zone, without which the instant would depend on the machine.
const DATE_TIME = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(?:Z|([+-])(\d{2}):(\d{2}))$/u;

/** Minutes of the offset, or null for one that PostgreSQL does not take. */
const offsetOf = (sign: string | undefined, hours: string, minutes: string): number | null => {
  if (Number(hours) > 15 || Number(minutes) > 59) return null;
  return (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes));
};

/** The microseconds since 1970 of a date-time in the closed form, or null for every other text. */
export const instantOf = (text: string): bigint | null => {
  const [, local, fraction = "", sign, hours = "0", minutes = "0"] = DATE_TIME.exec(text) ?? [];
  if (local === undefined || local.startsWith("0000")) return null;
  const at = new Date(`${local}Z`);
  // A day or an hour that does not exist is read as a later one or as none, so it does not come back as the same text.
  if (Number.isNaN(at.getTime()) || at.toISOString() !== `${local}.000Z`) return null;
  const offset = offsetOf(sign, hours, minutes);
  return offset === null ? null : BigInt(at.getTime() - offset * 60_000) * 1000n + BigInt(fraction.padEnd(6, "0"));
};
