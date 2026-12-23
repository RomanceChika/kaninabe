import type { CommandRow } from "../../shared/src/commands.ts";

export const commands = [
  {
    name: "sync",
    summary: "Plans one issue for each PR row of the table of the units of work that is at or before the current stage (rows of the product are left out), from the table and the brief only; with `--send` it would create or update them (not implemented: from the command line it plans only).",
    args: [],
    options: [
      { name: "--stage", summary: "Required: the current stage (a whole number).", value: "stage" },
      { name: "--repo", summary: "Required: the repository that holds the briefs, as owner/name, for the permanent links.", value: "owner/name" },
      { name: "--base", summary: "Required: the full id of the base commit of the permanent links.", value: "commit" },
      { name: "--send", summary: "Send the creations and updates instead of only planning them (not implemented from the command line)." },
    ],
    when: ["hand"],
  },
  {
    name: "check",
    summary: "Reports the rows at or before the current stage (rows of the product are left out) that have no issue or more than one, and the issues of a unit that has no row; from the command line it stops before judging, because the real way to read the issues does not exist yet.",
    args: [],
    options: [{ name: "--stage", summary: "Required: the current stage (a whole number).", value: "stage" }],
    when: ["hand"],
  },
] as const satisfies readonly CommandRow[];
