import { z } from "zod";
import type { Named } from "./places.ts";
import { readForm } from "./read.ts";
import type { FormName } from "./schema.ts";

export interface Brief {
  readonly id: string;
  readonly parent: string;
  readonly kind: string;
  readonly notOurs: readonly string[];
  readonly touches: readonly string[];
}

export interface Plan {
  readonly brief: string;
  readonly designAt: readonly string[];
  readonly contentAt: readonly string[];
  readonly doneWhen: readonly { readonly check: string; readonly target?: string }[];
  readonly questions: readonly string[];
}

type Typed<T> = { readonly value: T } | { readonly errors: readonly string[] };

// The form has been judged when these read it: they only give its values their types.
const text = z.string();
const brief = z.object({ id: text, parent: text, kind: text, scope: z.object({ touches: z.array(text), not_ours: z.array(text) }) });
const plan = z.object({
  brief: text,
  design_changes: z.array(z.object({ at: text })),
  content_at: z.array(text),
  done_when: z.array(z.object({ check: text, target: text.exactOptional() })),
  questions: z.array(z.object({ at: text })),
});
const pbis = z.object({ pbis: z.array(z.object({ issue: text, title: text })) });

const typed = <S, T>(form: FormName, source: string, shape: z.ZodType<S>, made: (value: S) => T): Typed<T> => {
  const read = readForm(form, source);
  return "errors" in read ? read : { value: made(shape.parse(read.value)) };
};

export const readBrief = (source: string): Typed<Brief> => typed("brief", source, brief, ({ id, parent, kind, scope }) => ({ id, parent, kind, notOurs: scope.not_ours, touches: scope.touches }));

export const readPlan = (source: string): Typed<Plan> =>
  typed("plan", source, plan, (value) => ({ brief: value.brief, designAt: value.design_changes.map(({ at }) => at), contentAt: value.content_at, doneWhen: value.done_when, questions: value.questions.map(({ at }) => at) }));

/** The parents that a list has: the number of each with its title. */
export const readParents = (source: string): Typed<ReadonlyMap<string, string>> => {
  const read = typed("pbis", source, pbis, (value) => value.pbis);
  if ("errors" in read) return read;
  const value = new Map(read.value.map(({ issue, title }) => [issue, title]));
  return value.size === read.value.length ? { value } : { errors: ["pbis: the same issue twice"] };
};

/** The entries of a brief and a plan that name paths; a file that is not of its form names none. */
export const namedIn = (brief: string, plan: string): Named => {
  const scope = readBrief(brief);
  const planned = readPlan(plan);
  return {
    ...("value" in scope ? { touches: scope.value.touches, notOurs: scope.value.notOurs } : { touches: [], notOurs: [] }),
    ...("value" in planned ? { designAt: planned.value.designAt, contentAt: planned.value.contentAt, targets: planned.value.doneWhen.flatMap((row) => row.target ?? []) } : { designAt: [], contentAt: [], targets: [] }),
  };
};
