import type { CommandRow } from "../../shared/src/commands.ts";

/** The commands of `gate`: one row per command, the only source of its usage, of its handlers and of the tool list. */
export const commands = [
  { name: "freeze", summary: "Judges the paths of a change against the freeze list of the base checkout.", args: [{ name: "input.json", summary: "the scope input of the change" }], when: ["part"] },
  { name: "pr-scope", summary: "Judges the scope of a change: its kind, its place, the sizes of its parts.", args: [{ name: "input.json", summary: "the scope input of the change" }], when: ["ci"] },
  { name: "brief-scope", summary: "Checks the changed paths and change types of a pull request against item 4 (Scope) of its brief.", args: [{ name: "input.json", summary: "the scope input of the change" }], when: ["part"] },
  { name: "brief-form", summary: "Checks the form of the unit brief and compares its Kind and Cast with the pull request record.", args: [{ name: "input.json", summary: "the scope input of the change" }], when: ["part"] },
  { name: "unit-form", summary: "Checks that each brief and plan that a pull request changes, and those of its unit, are of the form of the schema and name what is there, and that no brief stands in another place.", args: [{ name: "input.json", summary: "the scope input of the change" }], when: ["part"] },
  { name: "unit", summary: "Checks the form of the brief of a unit, and of its plan when there is one, in the work tree, and prints the SHA-256 of each; while `questions` of the plan holds one, it prints `open` and exits 1.", args: [{ name: "unit", summary: "the id of the unit" }], when: ["hand"] },
  { name: "keys", summary: "Prints the tables of the keys of a brief and a plan, as brief-writing.md and plan-writing.md hold them.", args: [], when: ["hand"] },
  {
    name: "carry",
    summary: "Judges that a carry PR adds only the destination files of one listed move, and that each is byte-equal (content and mode) to its source file at the base.",
    args: [{ name: "input.json", summary: "the scope input of the change" }],
    when: ["part"],
  },
  {
    name: "done-when",
    summary: "Judges the brief and the plan of a unit in the work tree, runs the checks that `done_when` of the plan names, prints one line per check (green or red) and writes the output of each to a log.",
    args: [{ name: "unit", summary: "the id of the unit" }],
    when: ["hand"],
  },
  {
    name: "brief-run",
    summary: "Runs the commands of the item Done when of a brief file and of the item Facts when it has one, prints one line per entry (green, red or unjudged) and writes the output of each to a log; the caller holds the brief and calls it by hand.",
    args: [{ name: "brief path", summary: "the path of the brief file, read from where the call is made" }],
    options: [
      { name: "--items", summary: "run only the entries of item 7 or of item 8", value: "7|8" },
      { name: "--when", summary: "run only the entries of item 8 with this when:", value: "planning|before the push|on the PR" },
      { name: "--only", summary: "run only one entry of the item that --items names", value: "number" },
      { name: "--var", summary: "give a value to a variable name of the commands (repeat for several)", value: "NAME=value" },
      { name: "--timeout", summary: "stop a command after this many seconds (default 600)", value: "seconds" },
    ],
    when: ["hand"],
  },
  {
    name: "results",
    summary:
      "Judges the results of the checks of a pull request, from the base checkout alone: each job that the policy of the base names for the kind must be a success of the pull_request event, of this base and this head, from a workflow file that the head leaves as the base has it (exit 2 when the kind is missing).",
    args: [{ name: "input.json", summary: "the result set of the pull request, with its kind, its base and its head" }],
    when: ["part"],
  },
  { name: "review-record", summary: "Judges the review record of a pull request against the casts and the per-role namings of bindings.yaml.", args: [{ name: "input.json", summary: "the facts of the pull request that collect wrote" }], when: ["part"] },
  { name: "basis", summary: "Judges the order of the basis commits and the implementation commits of a change.", args: [{ name: "input.json", summary: "the facts of the pull request that collect wrote" }], when: ["part"] },
  { name: "collect", summary: "Reads the facts of a pull request from git and writes them to the place its request names, with the scope input when the head holds a record of the right form.", args: [{ name: "input.json", summary: "the request: base, head, repository, pull request number and output place" }], when: ["part"] },
  { name: "judge", summary: "Runs collect and the judging commands in turn (freeze, pr-scope, brief-scope, brief-form and carry only when collect wrote the scope input) and prints one verdict; when the request says the pull request is a draft, a finding that comes only from a round of reviewer-b that is not there yet is a wait, and the verdict can be green.", args: [{ name: "input.json", summary: "the request, as for collect, with an optional field draft (true or false) that says whether the pull request is a draft" }], when: ["ci", "hand"] },
  {
    name: "local-pass run",
    summary: "Runs the list of checks of the v3 tree once before a push and records the result.",
    args: [{ name: "base", summary: "the full id of the current commit of the base branch" }],
    when: ["hand"],
  },
  {
    name: "local-pass check",
    summary: "Judges whether the local pass and the review record of a head allow a push; the pre-push hook runs it.",
    args: [
      { name: "head", summary: "the full id of the commit that is pushed" },
      { name: "git dir", summary: "the absolute path of the git directory of the push" },
      { name: "work tree", summary: "the absolute path of the work tree of the push" },
    ],
    when: ["push", "hand"],
  },
  { name: "dates", summary: "Judges that plan/dates.json is accepted and that no other file of .github/**, the two design files and the tool sources holds a date.", args: [], when: ["hand"] },
  {
    name: "stage",
    summary: "Judges that the stage of the unit of a pull request is open (the exit of the stage before it is complete), and, for the nightly run, that no stage is past its due day with its exit not complete.",
    args: [{ name: "input.json", summary: "the input: for (pr or nightly), unit (for pr only) and now (an ISO 8601 time with an offset); the other values are read from the base checkout" }],
    when: ["hand"],
  },
  {
    name: "stage exit",
    summary: "Judges that the record of a stage names every item of the exit list of that stage and no item that list does not have.",
    args: [
      { name: "list", summary: "the JSON file of the exit list: the items of each stage, each with its name and the sentence that must be true on dev" },
      { name: "record", summary: "the JSON file of the record: the stage it ends, the commit of dev it checked at and, for each item, where it checked" },
    ],
    when: ["hand"],
  },
  { name: "pre-commit", summary: "Runs the static checks that the staged paths select, on a work tree that is what is staged.", args: [], when: ["commit"] },
  {
    name: "commit-identity",
    summary: "Judges the form, the identity and the message keys of one commit by the identity block of bindings.yaml at that commit; the commit-msg hook runs it.",
    args: [{ name: "commit", summary: "the full id of the commit" }],
    when: ["commit"],
  },
] as const satisfies readonly CommandRow[];
