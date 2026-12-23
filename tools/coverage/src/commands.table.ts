import type { CommandRow } from "../../shared/src/commands.ts";

export const commands = [
  {
    name: "",
    summary:
      "Compares the list of required case ids with a generated list, by whole id: exits 1 and names every required id the generated list lacks, exits 2 for a list that cannot be read or breaks the form (empty, blank line, space, carriage return, repeated id, a character outside letters, digits, - and _), and otherwise exits 0, naming the ids only the generated list has.",
    args: [
      { name: "required", summary: "Path of the list of required case ids, one id per line" },
      { name: "generated", summary: "Path of the generated list of case ids, one id per line" },
    ],
    when: ["hand"],
  },
] as const satisfies readonly CommandRow[];
