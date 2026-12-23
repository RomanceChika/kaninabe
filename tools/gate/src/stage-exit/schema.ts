import { z } from "zod";

const text = z.string().min(1);
/** A name is printed on one line: no control character (C0, delete, C1). */
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const name = z.string().min(1).refine((v) => !CONTROL.test(v), "has a control character");
/** A name written twice is told quoted, so a control character is an escape in the line, not a line break. JSON.stringify leaves delete and the C1 controls as they are, so they are escaped here. */
const shown = (n: string): string => JSON.stringify(n).replace(/[\u007f-\u009f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
const dup = (names: readonly string[]): string | undefined => names.find((n, i) => names.indexOf(n) !== i);

const listItem = z.object({ id: name, must: text }).strict();
const listStage = z
  .object({ stage: name, items: z.array(listItem).min(1) })
  .strict()
  .superRefine((s, ctx) => {
    const d = dup(s.items.map((i) => i.id));
    if (d !== undefined) ctx.addIssue({ code: "custom", path: ["items"], message: `${shown(d)} is written twice` });
  });

/** The exit list: the stages, each with its items. */
export const exitListSchema = z
  .object({ stages: z.array(listStage).min(1) })
  .strict()
  .superRefine((l, ctx) => {
    const d = dup(l.stages.map((s) => s.stage));
    if (d !== undefined) ctx.addIssue({ code: "custom", path: ["stages"], message: `stage ${shown(d)} is written twice` });
  });

const recordItem = z.object({ id: name, evidence: text }).strict();

/** The record of one stage: the commit of `dev` it checked at and where each item was checked. */
export const exitRecordSchema = z
  .object({ stage: name, commit: z.string().regex(/^[0-9a-f]{40}$/), items: z.array(recordItem) })
  .strict()
  .superRefine((r, ctx) => {
    const d = dup(r.items.map((i) => i.id));
    if (d !== undefined) ctx.addIssue({ code: "custom", path: ["items"], message: `${shown(d)} is written twice` });
  });

export type ExitList = z.infer<typeof exitListSchema>;
export type ExitRecord = z.infer<typeof exitRecordSchema>;
