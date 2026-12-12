import { usageLines } from "../../../shared/src/commands.ts";
import { commands } from "../commands.table.ts";

/** The usage that `gate` prints: made from the table of its commands. */
export const GATE_USAGE: readonly string[] = usageLines("gate", commands);
