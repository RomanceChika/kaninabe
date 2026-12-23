import type { LimitRow } from "../../../lint-limits.table.ts";

/** The rules of the rows that fail without a ground. */
export const failingWithoutGround = (rows: readonly LimitRow[]): string[] => rows.filter((row) => row.effect === "fail" && row.ground.trim() === "").map((row) => row.rule);
