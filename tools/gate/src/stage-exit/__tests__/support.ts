import { fake } from "../../__tests__/support.ts";
import { main } from "../../main.ts";

/** The files of a case, by the path the command is given. */
export const LIST = "list.json";
export const RECORD = "record.json";

/** A commit of `dev` as the record writes it: a full lower-case id. */
export const COMMIT = "a".repeat(40);

/** An exit list: each stage with the names of its items; the sentence of an item is made from its name. */
export const listOf = (stages: readonly (readonly [string, readonly string[]])[]): { stages: { stage: string; items: { id: string; must: string }[] }[] } => ({
  stages: stages.map(([stage, ids]) => ({ stage, items: ids.map((id) => ({ id, must: `${id} holds on dev` })) })),
});

/** A record that ends `stage` and gives each named item a place where it was checked. */
export const recordOf = (stage: string, ids: readonly string[]): { stage: string; commit: string; items: { id: string; evidence: string }[] } => ({
  stage,
  commit: COMMIT,
  items: ids.map((id) => ({ id, evidence: `where ${id} was checked` })),
});

/** What `gate stage exit` printed and answered for the two files; a value that is not text is written as JSON. */
export const run = (list: unknown, record: unknown): { code: number; out: string[] } => {
  const text = (value: unknown): string => (typeof value === "string" ? value : JSON.stringify(value));
  const f = fake({ [LIST]: text(list), [RECORD]: text(record) });
  return { code: main(["stage", "exit", LIST, RECORD], f.io), out: f.out };
};

/** The same with a file that is not there (`undefined`). */
export const runWithout = (files: { list?: unknown; record?: unknown }): { code: number; out: string[] } => {
  const text = (value: unknown): string => (typeof value === "string" ? value : JSON.stringify(value));
  const present: Record<string, string> = {};
  if (files.list !== undefined) present[LIST] = text(files.list);
  if (files.record !== undefined) present[RECORD] = text(files.record);
  const f = fake(present);
  return { code: main(["stage", "exit", LIST, RECORD], f.io), out: f.out };
};

/** The finding lines reduced to `<rule> <path>` (the sentence after them is the command's own words), and the last line as printed. */
export const named = (out: readonly string[]): { findings: string[]; last: string } => ({
  findings: out.slice(0, -1).map((line) => line.split(": ")[0] ?? ""),
  last: out.at(-1) ?? "",
});
