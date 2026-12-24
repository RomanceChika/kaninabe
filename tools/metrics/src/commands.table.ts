import type { CommandRow } from "../../shared/src/commands.ts";

export const commands = [
  {
    name: "",
    summary: "Reports brief versions, full review rounds, lead time, target overruns and finding counts by cause for each unit.",
    args: [],
    options: [{ name: "--unit", summary: "Limit the report and totals to this unit.", value: "id" }],
    when: ["hand"],
  },
  {
    name: "wip",
    summary: "Names each open pull request of a recorded list that is open or idle longer than the limits of plan/dates.json, and a list longer than the limit of the stage.",
    args: [
      { name: "list", summary: "The JSON file of the recorded list: its time `at` and the pull requests `prs`." },
      { name: "stage", summary: "The stage whose limit of open pull requests is applied." },
    ],
    when: ["hand"],
  },
  {
    name: "stop",
    summary: "Writes `stop: true` and names each stop value of plan/dates.json that a recorded set of measurements meets: the points of stages 0 and 1, checkpoint B, contract pull requests merged within the window, a boundary changed again.",
    args: [{ name: "record", summary: "The JSON file of the recorded measurements." }],
    when: ["hand"],
  },
] as const satisfies readonly CommandRow[];
