import type { CommandRow } from "../../shared/src/commands.ts";

export const commands = [
  {
    name: "",
    summary:
      "Checks that each promise (a `- <id>: ` line of the `SPEC.md` of a module; a line that looks like a promise and is not in that exact form is a finding) has a test (a title that starts with its id and a space, and not with the id and `control`) and a control (a title that starts with the id and `control`), that the ids are of the form of K5 and not used twice, and, with a report, that all of them passed and that the report holds no skipped, pending, todo or disabled test; exits 1 and names each finding; exits 2 when a verdict cannot be reached (the arguments, or a file that is missing, unreadable or malformed); the last line of a verdict is `promises: green` or `promises: <count> finding(s)`.",
    args: [
      { name: "modules", summary: "Path of the module tree (arch/v3/module-tree.json), which gives the folder of each module" },
      { name: "tree", summary: "Path of the folder that the module folders are in (the root of the repository)" },
      { name: "report", summary: "Path of the JSON report of vitest", optional: true },
    ],
    when: ["hand"],
  },
  {
    name: "playbooks",
    summary:
      "Exits 1 and names each place in a `*.md` under the folder where a word of the bindings (a model, an author or committer name, an actor id, an actor name) is named as a word unit, ignoring case; exits 2 when a verdict cannot be reached (the arguments, a file, or bindings without a word); the last line of a verdict is `promises: green` or `promises: <count> finding(s)`.",
    args: [
      { name: "bindings", summary: "Path of bindings.yaml, whose model, guard_read_model, author_name, committer_name and name values and the actor- keys are the words" },
      { name: "dir", summary: "Path of the folder of the playbooks" },
    ],
    when: ["hand"],
  },
  {
    name: "notes",
    summary:
      "Exits 1 and names each `[legacy: path]` note of a `SPEC.md` or a `*.test.ts` whose path is not allowed or is not in the tree; exits 2 when a verdict cannot be reached; the last line of a verdict is `promises: green` or `promises: <count> finding(s)`.",
    args: [{ name: "tree", summary: "Path of the folder that the notes' paths are from (the root of the repository)" }],
    when: ["hand"],
  },
] as const satisfies readonly CommandRow[];
