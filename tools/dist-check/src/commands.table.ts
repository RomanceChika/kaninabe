import type { CommandRow } from "../../shared/src/commands.ts";

export const commands = [
  {
    name: "",
    summary:
      "Runs every row of the given routes (a file of the form of `gate.routes`) on a tree that was already exported, each route on its own copy of the tree (removed afterwards), as a node program whose working folder is the copy and whose environment is small (the folder of node on `PATH`, and a `HOME` and a `TMPDIR` in the copy's holder), and exits 1 and names each route that is not served at the given stage (a route is served when its target module, found in the tree by the module tree, is in the tree and its command run from the copy alone exits 0), each served route that is earlier than its stage, each link of the tree that does not point to a file of the tree (no route is run on such a tree), and each difference between the given routes and the route table of section 26 of the book; exits 2 when a verdict cannot be reached (the arguments, a file, the tree (including a file in it that is neither a file, a folder nor a link, such as a pipe), a target that the module tree does not know, a route that does not finish); the last line of a verdict is `dist-check: green` or `dist-check: <count> finding(s)`.",
    args: [
      { name: "routes", summary: "Path of a JSON file with the rows to run, in the form of `gate.routes`: a list of rows with command, target (a module name), since and row" },
      { name: "modules", summary: "Path of the module tree (arch/v3/module-tree.json), which gives the folder of each module in the tree" },
      { name: "book", summary: "Path of the book (arch/v3/interfaces.md), whose section 26 holds the route table" },
      { name: "stage", summary: "The stage to check at, a whole number: a route is expected to be served when its `since` is not above it" },
      { name: "tree", summary: "Path of the exported tree, already made by the caller and left as it is (it is copied): a folder with a package.json whose `bin` is the entry that is given the command of each route" },
    ],
    when: ["hand"],
  },
] as const satisfies readonly CommandRow[];
