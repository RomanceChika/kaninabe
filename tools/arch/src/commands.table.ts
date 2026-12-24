import type { CommandRow } from "../../shared/src/commands.ts";

/** The commands of `arch`: one row per command, the only source of its usage, of its handlers and of the tool list. */
export const commands = [
  { name: "check", summary: "Judges a snapshot of the tracked files against the design files and the tables of the tools.", args: [], when: ["commit", "ci", "hand"] },
  { name: "sync", summary: "Writes the files that the design files and the tables of the tools generate.", args: [], when: ["hand"] },
  {
    name: "frozen",
    summary:
      "Fails when a given path is in a frozen tree, unless the one record that the PR added is of kind frozen-security-fix. The arguments are read from the start: one or more pairs `--record <path>` and then a lone `--` give the records, and every word after the `--` is a path; any other list has no option, and every word of it is a path.",
    args: [{ name: "path", summary: "a changed path (with records, only after the lone `--`; a path named `--record` or `--` is a path there)", optional: true, repeat: true }],
    options: [
      {
        name: "--record",
        summary: "a record file (records/<id>.json) that the PR added, read from the work tree; only in the pairs that start the list and are followed by a lone `--`; given exactly once and of kind frozen-security-fix, it lets the frozen paths pass (repeat the pair for each added record)",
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
  { name: "check-workflows", summary: "Names the tracked workflow files under .github/workflows/ that have the key continue-on-error in a job or a step, or that it cannot read to the end.", args: [], when: ["hand"] },
  {
    name: "stoppers",
    summary: "Judges the stopper table against the list of ids, the table of units and the checks of the tools (every id has a row, every named check is real, every row in force has one of three marks).",
    args: [],
    when: ["hand"],
  },
] as const satisfies readonly CommandRow[];
