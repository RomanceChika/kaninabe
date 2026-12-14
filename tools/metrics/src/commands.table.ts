import type { CommandRow } from "../../shared/src/commands.ts";

export const commands = [
  {
    name: "",
    summary: "Reports brief versions, full review rounds, lead time, target overruns and finding counts by cause for each unit.",
    args: [],
    options: [{ name: "--unit", summary: "Limit the report and totals to this unit.", value: "id" }],
    when: ["hand"],
  },
] as const satisfies readonly CommandRow[];
