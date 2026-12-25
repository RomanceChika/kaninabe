import type { CommandRow } from "../../shared/src/commands.ts";

export const commands = [
  {
    name: "",
    summary:
      "For each section of the book, compares the union of the exported declarations of the entries that it marks as landed with its ts blocks, and exits 1 and names each difference and each entry that exports something without a mark; exits 2 when a verdict cannot be reached (the arguments, or a file that is missing, unreadable or malformed); the last line of a verdict is `book: green` or `book: <count> finding(s)`.",
    args: [
      { name: "book", summary: "Path of the book (arch/v3/interfaces.md)" },
      { name: "modules", summary: "Path of the module tree (arch/v3/module-tree.json), which gives the folder and the units of each module" },
      { name: "tree", summary: "Path of the folder that the module folders are in (the root of the repository)" },
    ],
    when: ["hand"],
  },
] as const satisfies readonly CommandRow[];
