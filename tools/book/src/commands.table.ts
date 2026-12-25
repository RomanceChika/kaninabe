import type { CommandRow } from "../../shared/src/commands.ts";

export const commands = [
  {
    name: "",
    summary:
      "Compares the exported declarations of each entry that the book marks as landed (the whole entry, or the names that the mark lists) with the ts blocks of its section of the book, and exits 1 and names each difference, each entry that exports something that no mark says has landed, and each thing that a mark of the base book says and the book no longer does; exits 2 when a verdict cannot be reached (the arguments, or a file that is missing, unreadable or malformed); the last line of a verdict is `book: green` or `book: <count> finding(s)`.",
    args: [
      { name: "book", summary: "Path of the book (arch/v3/interfaces.md)" },
      { name: "modules", summary: "Path of the module tree (arch/v3/module-tree.json), which gives the folder and the units of each module" },
      { name: "tree", summary: "Path of the folder that the module folders are in (the root of the repository)" },
      { name: "base book", summary: "Path of the text of the book at the base; without it a removed mark is not checked", optional: true },
    ],
    when: ["hand"],
  },
] as const satisfies readonly CommandRow[];
