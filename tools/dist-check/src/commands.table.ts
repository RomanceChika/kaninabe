import type { CommandRow } from "../../shared/src/commands.ts";

export const commands = [
  {
    name: "",
    summary:
      "Runs every row of `gate.routes` on a tree exported from a tag, each route on its own copy of the tree (removed afterwards), as a node program whose working folder is the copy and whose environment is small and has no path of this repository, and exits 1 and names each route that is not served at the given stage (a route is served when its target runs from the copy alone and exits 0), each served route that is earlier than its stage, and each difference between the rows of `gate.routes` and the route table of section 26 of the book; exits 2 when a verdict cannot be reached (the arguments, a file, the tree or a link in it that does not point into it, whether or not the package has a bin, a route that does not finish); the last line of a verdict is `dist-check: green` or `dist-check: <count> finding(s)`.",
    args: [
      { name: "architecture", summary: "Path of architecture.json, which holds gate.routes and gate.distribution" },
      { name: "book", summary: "Path of the book (arch/v3/interfaces.md), whose section 26 holds the route table" },
      { name: "stage", summary: "The stage to check at, a whole number: a route is expected to be served when its `since` is not above it" },
      { name: "tree", summary: "Path of the exported tree: a folder with a package.json whose `bin` is the entry that is given the command of each route" },
    ],
    when: ["hand"],
  },
] as const satisfies readonly CommandRow[];
