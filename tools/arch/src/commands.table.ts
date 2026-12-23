import type { CommandRow } from "../../shared/src/commands.ts";

/** The commands of `arch`: one row per command, the only source of its usage, of its handlers and of the tool list. */
export const commands = [
  { name: "check", summary: "Judges a snapshot of the tracked files against the design files and the tables of the tools.", args: [], when: ["commit", "ci", "hand"] },
  { name: "sync", summary: "Writes the files that the design files and the tables of the tools generate.", args: [], when: ["hand"] },
  {
    name: "frozen",
    summary: "Fails when a given path is in a frozen tree, unless the one record that the PR added is of kind frozen-security-fix.",
    args: [{ name: "path", summary: "a changed path", optional: true, repeat: true }],
    options: [
      {
        name: "--record",
        summary: "a record file (records/<id>.json) that the PR added, read from the work tree; given exactly once and of kind frozen-security-fix, it lets the frozen paths pass (repeat it for each added record)",
        value: "path",
      },
    ],
    when: ["commit", "ci", "hand"],
  },
  {
    name: "work-units",
    summary: "Judges the table of the units of work against the module tree and the riders of the gate data (cycles, missing deps, hosts and places, the size of a PR).",
    args: [],
    when: ["hand"],
  },
] as const satisfies readonly CommandRow[];
