import type { CommandRow } from "../../shared/src/commands.ts";

/** The commands of `arch`: one row per command, the only source of its usage, of its handlers and of the tool list. */
export const commands = [
  { name: "check", summary: "Judges a snapshot of the tracked files against the design files and the tables of the tools.", args: [], when: ["commit", "ci", "hand"] },
  { name: "sync", summary: "Writes the files that the design files and the tables of the tools generate.", args: [], when: ["hand"] },
  {
    name: "frozen",
    summary: "Fails when a given path is in a frozen tree.",
    args: [{ name: "path", summary: "a changed path", optional: true, repeat: true }],
    when: ["commit", "ci", "hand"],
  },
] as const satisfies readonly CommandRow[];
