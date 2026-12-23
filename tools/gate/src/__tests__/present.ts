/** The value itself, or a failure of the test that names the absence; for a lookup that the case sets up to succeed. */
export const present = <T>(value: T | null | undefined): T => {
  if (value === null || value === undefined) throw new Error("expected a value to be present");
  return value;
};

/** The entries of a plain object, as a record; a failure of the test for anything else. */
export const rawOf = (value: unknown): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("expected a plain object");
  return Object.fromEntries(Object.entries(value));
};

/** The items of a list; a failure of the test for anything else. */
export const listOf = (value: unknown): unknown[] => {
  if (!Array.isArray(value)) throw new Error("expected a list");
  return value;
};

/** The plain object that a JSON text holds. */
export const jsonObject = (text: string): Record<string, unknown> => rawOf(JSON.parse(text));
