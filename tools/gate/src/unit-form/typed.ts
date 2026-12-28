import { readForm } from "./read.ts";
import type { Value } from "./read.ts";

export interface Brief {
  readonly id: string;
  readonly parent: string;
  readonly kind: string;
  readonly touches: readonly string[];
}

export interface Plan {
  readonly brief: string;
  readonly designAt: readonly string[];
  readonly contentAt: readonly string[];
  readonly doneWhen: readonly { readonly check: string; readonly target?: string }[];
  readonly questions: number;
}

type Typed<T> = { readonly value: T } | { readonly errors: readonly string[] };

// The form has been judged when these read it, so a key that is not there reads as empty.
const at = (value: Value | undefined, name: string): Value | undefined => (typeof value === "object" && !Array.isArray(value) ? Object.entries(value).find(([key]) => key === name)?.[1] : undefined);
const text = (value: Value | undefined): string => (typeof value === "string" ? value : "");
const items = (value: Value | undefined): readonly Value[] => (Array.isArray(value) ? value : []);

export const readBrief = (source: string): Typed<Brief> => {
  const read = readForm("brief", source);
  if ("errors" in read) return read;
  const { value } = read;
  return { value: { id: text(at(value, "id")), parent: text(at(value, "parent")), kind: text(at(value, "kind")), touches: items(at(at(value, "scope"), "touches")).map(text) } };
};

export const readPlan = (source: string): Typed<Plan> => {
  const read = readForm("plan", source);
  if ("errors" in read) return read;
  const { value } = read;
  return {
    value: {
      brief: text(at(value, "brief")),
      designAt: items(at(value, "design_changes")).map((row) => text(at(row, "at"))),
      contentAt: items(at(value, "content_at")).map(text),
      doneWhen: items(at(value, "done_when")).map((row) => {
        const target = at(row, "target");
        return { check: text(at(row, "check")), ...(target === undefined ? {} : { target: text(target) }) };
      }),
      questions: items(at(value, "questions")).length,
    },
  };
};

/** The parents that a list has: the number of each with its title. */
export const readParents = (source: string): Typed<ReadonlyMap<string, string>> => {
  const read = readForm("pbis", source);
  if ("errors" in read) return read;
  const rows = items(at(read.value, "pbis")).map((row) => [text(at(row, "issue")), text(at(row, "title"))] as const);
  const value = new Map(rows);
  return value.size === rows.length ? { value } : { errors: ["pbis: the same issue twice"] };
};
