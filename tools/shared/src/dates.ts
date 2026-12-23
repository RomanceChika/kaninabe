import { datesSchema, type Dates } from "./schemas.ts";

export type DatesRead = { kind: "ok"; dates: Dates } | { kind: "refused"; reason: string };

/** The table `plan/dates.json` from its text, or why it is refused: absent, not JSON, or outside `datesSchema`. Nothing is filled in; a date that is not set stays `null`. */
export const readDates = (text: string | undefined): DatesRead => {
  if (text === undefined) return { kind: "refused", reason: "the file is absent" };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { kind: "refused", reason: "the text is not JSON" };
  }
  const parsed = datesSchema.safeParse(json);
  return parsed.success ? { kind: "ok", dates: parsed.data } : { kind: "refused", reason: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
};
