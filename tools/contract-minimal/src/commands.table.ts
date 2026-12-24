import type { CommandRow } from "../../shared/src/commands.ts";

export const commands = [
  {
    name: "",
    summary:
      "Judges the tree of the checkout at the head of a contract PR: builds the base with only the change of the module (`tsc -b`), and names every changed file of a dependent of the module that has no diagnostic there (the build reports no diagnostic for it; a file that the build does not include is not told apart); exits 1 for such a file, exits 2 when it cannot be judged (an unknown module, a base or a head that is no commit, a head that is not the checked-out commit, a changed dependent `.ts` file that the head adds (the base tree does not have it), a base build that has a diagnostic or does not build by itself, a project that cannot be built, the arguments) and otherwise exits 0.",
    args: [
      { name: "module", summary: "the name of the module of the contract in `architecture.json`; its dependents are the modules that list it in `imports` in the union of the tables of the base commit and the head commit, each read from its own commit" },
      { name: "base", summary: "the full id of the base commit" },
      { name: "head", summary: "the full id of the head commit, the one that is checked out" },
    ],
    when: ["ci", "hand"],
  },
] as const satisfies readonly CommandRow[];
