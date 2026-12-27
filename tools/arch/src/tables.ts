import type { CommandRow, OutsideRow } from "../../shared/src/commands.ts";
import { outside } from "../../outside.table.ts";
import { commands as arch } from "./commands.table.ts";
import { commands as book } from "../../book/src/commands.table.ts";
import { commands as contractMinimal } from "../../contract-minimal/src/commands.table.ts";
import { commands as coverage } from "../../coverage/src/commands.table.ts";
import { commands as distCheck } from "../../dist-check/src/commands.table.ts";
import { commands as gate } from "../../gate/src/commands.table.ts";
import { commands as metrics } from "../../metrics/src/commands.table.ts";
import { commands as mutation } from "../../mutation/src/commands.table.ts";
import { commands as productCi } from "../../product-ci/src/commands.table.ts";
import { commands as promises } from "../../promises/src/commands.table.ts";
import { commands as quiet } from "../../quiet/src/commands.table.ts";

/** The tables of the interfaces of the tools: the tables of the programs by program name, and the table of the tools outside `tools/`. */
export interface Tables {
  readonly programs: Readonly<Record<string, readonly CommandRow[]>>;
  readonly outside: readonly OutsideRow[];
}

/**
 * The values of the tables, imported (a tool of `tools/` may import another: only `@kaninabe/*` and modules are barred). A program of `tools/` that is
 * not listed here is found by the check `commands-impl`, so that the list cannot fall behind the directories.
 */
export const tables: Tables = { programs: { arch, book, "contract-minimal": contractMinimal, coverage, "dist-check": distCheck, gate, metrics, mutation, "product-ci": productCi, promises, quiet }, outside };
