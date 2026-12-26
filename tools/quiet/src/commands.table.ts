import type { CommandRow } from "../../shared/src/commands.ts";

/** The one command of `quiet`; the rows it can run are the table `rows.table.ts`. */
export const commands = [
  {
    name: "",
    summary: "Runs one row of the table of rows and keeps its whole output in a log; prints one line for a green run, more for a red one, and under CI the output of the row as well.",
    args: [
      { name: "row", summary: "a name of tools/quiet/src/rows.table.ts" },
      { name: "arguments", summary: "arguments added to the row (a row that promises to run everything takes none); one `--` in front of them is dropped", optional: true, repeat: true },
    ],
    when: ["commit", "ci", "hand"],
  },
] as const satisfies readonly CommandRow[];
