import { z } from "zod";

const path = z.string().min(1).refine((p) => !p.startsWith("/") && !p.endsWith("/"), "a path of the list is relative and has no trailing slash");

/** The file of the list of carry moves (R74); the gate reads it from the base checkout, so a carry PR cannot widen what it may add. */
export const CARRY_LIST = "tools/gate/fixtures/carry-moves.json";

/** `carry-moves.json`: each move is one carry PR; a part maps the file or tree at `from` to `to`, keeping every relative path. */
export const carryListSchema = z
  .strictObject({
    rule: z.string().min(1),
    moves: z.array(z.strictObject({ id: z.string().min(1), parts: z.array(z.strictObject({ from: path, to: path })).min(1) })).min(1),
  })
  .refine((list) => new Set(list.moves.map((m) => m.id)).size === list.moves.length, "a move id is listed twice");

export type CarryList = z.infer<typeof carryListSchema>;
export type CarryMove = CarryList["moves"][number];
export type CarryPart = CarryMove["parts"][number];

/** Whether `path` is `root` or a file under it (whole segments). */
export const within = (path: string, root: string): boolean => path === root || path.startsWith(`${root}/`);
