import { describe, expect, it } from "vitest";
import { scopeRuleIds } from "../pr-scope.ts";
import type { Architecture } from "../../../shared/src/schemas.ts";
import type { RiderPaths } from "../riders.ts";
import type { ScopeInput } from "../input.ts";
import { architecture, brief, input, scope, withRelease, withRider, withRiderRows } from "./support.ts";

interface Case {
  readonly name: string;
  readonly given: ScopeInput;
  readonly expected: readonly string[];
  /** The rules this case turns red (each must be a rule of `scopeRuleIds`). */
  readonly red?: readonly string[];
  /** The rules this silent case lets pass although the PR comes near them. */
  readonly silentFor?: readonly string[];
  readonly table?: Architecture;
  readonly riders?: RiderPaths;
}

const BOOK = "arch/v3/interfaces.md";
const HASHES = "arch/v3/design-files.sha256";
/** The shape of a module PR that has both kinds of rider: a stopper rider and a contract rider on base/findings. */
const PRE_SPLIT_ROWS = [
  { place: "base/findings", paths: ["compiler/base/**", BOOK] },
  { place: "tools/promises", paths: ["tools/promises/**", "tools/plants/promises/**"] },
] as const;
const preSplit = (extra: readonly { readonly place: string; readonly paths: readonly string[] }[] = []) => withRiderRows("A-03a", "spec/syntax", [...PRE_SPLIT_ROWS, ...extra]);
/** The pre-split riders with a module of the table released later (the rider does not lift the release rule). */
const preSplitUnreleased = (module: string, release: string) => {
  const pair = preSplit();
  const released = withRelease(module, release);
  return { riders: pair.riders, table: { ...pair.table, gate: { ...pair.table.gate, release: released.gate.release } } };
};
const src = (dir: string, rest: string): string => `${dir}/src/${rest}`;
/** What git says of the paths of a PR (the brief's file changes): the status of each path, "M" by default. */
const changes = (...rows: readonly (string | readonly [string, "A" | "M" | "D" | "T"])[]) => ({
  text: "",
  changes: rows.map((r) => (typeof r === "string" ? { path: r, status: "M" as const } : { path: r[0], status: r[1] })),
});

const moduleCases: readonly Case[] = [
  {
    name: "a module PR for a unit: its sources, its tests, the module entry, SPEC.md and the book section that names it",
    given: input({
      kind: "module",
      place: "base/findings",
      paths: [src("compiler/base", "findings/a.ts"), src("compiler/base", "findings/__tests__/a.test.ts"), src("compiler/base", "index.ts"), "compiler/base/SPEC.md", BOOK],
      bookSections: [1],
    }),
    expected: [],
    silentFor: ["outside-scope", "book-section", "kind-not-built", "unreleased", "size"],
  },
  {
    name: "a module PR for a whole module may touch the sources of every unit",
    given: input({ kind: "module", place: "base", paths: [src("compiler/base", "artifact/a.ts"), src("compiler/base", "findings/a.ts")] }),
    expected: [],
  },
  {
    name: "a module PR over two modules: the path of the other module is named",
    given: input({ kind: "module", place: "base", paths: [src("compiler/base", "findings/a.ts"), src("compiler/expr", "index.ts")] }),
    expected: ["outside-scope compiler/expr/src/index.ts"],
    red: ["outside-scope"],
  },
  {
    name: "a module PR for one unit may not touch the source of another unit of the module",
    given: input({ kind: "module", place: "base/findings", paths: [src("compiler/base", "artifact/a.ts")] }),
    expected: ["outside-scope compiler/base/src/artifact/a.ts"],
    red: ["outside-scope"],
  },
  {
    name: "a module PR may not touch the generated files of the module",
    given: input({ kind: "module", place: "base", paths: ["compiler/base/tsconfig.json", "compiler/package.json"] }),
    expected: ["outside-scope compiler/base/tsconfig.json", "outside-scope compiler/package.json"],
    red: ["outside-scope"],
  },
  {
    name: "a stopper path in a module PR is named",
    given: input({ kind: "module", place: "base", paths: [src("compiler/base", "findings/a.ts"), "tools/arch/src/a.ts", "bindings.yaml"] }),
    expected: ["stopper-path tools/arch/src/a.ts", "stopper-path bindings.yaml"],
    red: ["stopper-path"],
  },
  {
    name: "a module PR for cli may not edit the registry",
    given: input({ kind: "module", place: "cli/registry", paths: [src("compiler/cli", "registry/a.ts")] }),
    expected: ["registry-path compiler/cli/src/registry/a.ts"],
    red: ["registry-path"],
  },
  {
    name: "a module PR for another unit of cli may edit its own unit",
    given: input({ kind: "module", place: "cli/node", paths: [src("compiler/cli", "node/a.ts")] }),
    expected: [],
    silentFor: ["registry-path"],
  },
  {
    name: "a book section that names another unit is refused, naming the section",
    given: input({ kind: "module", place: "base/findings", paths: [BOOK], bookSections: [1, 2] }),
    expected: ["book-section arch/v3/interfaces.md#2"],
    red: ["book-section"],
  },
  {
    name: "a book change with no section declared is refused",
    given: input({ kind: "module", place: "base/findings", paths: [BOOK], bookSections: [] }),
    expected: ["book-section arch/v3/interfaces.md"],
    red: ["book-section"],
  },
  {
    name: "a change before the first section of the book is refused, as are sections that name no module",
    given: input({ kind: "module", place: "base", paths: [BOOK], bookSections: [-1, 0, 26] }),
    expected: ["book-section arch/v3/interfaces.md#-1", "book-section arch/v3/interfaces.md#0", "book-section arch/v3/interfaces.md#26"],
    red: ["book-section"],
  },
  {
    name: "a whole-module place takes a section whose heading has only the prefix tokens of the module",
    given: input({ kind: "module", place: "lower", paths: [BOOK], bookSections: [12] }),
    expected: [],
  },
  {
    name: "a unit place takes a section that names the module and the unit separately",
    given: input({ kind: "module", place: "spec/syntax", paths: [BOOK], bookSections: [5] }),
    expected: [],
  },
  {
    name: "a unit of the book heading may be written as module/unit",
    given: input({ kind: "module", place: "lower/access", paths: [BOOK], bookSections: [13] }),
    expected: [],
    silentFor: ["book-section"],
  },
];

const riderCases: readonly Case[] = [
  {
    name: "a stopper rider in its host (unit and place both equal) with two reviewer lines is silent",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [src("compiler/spec", "syntax/a.ts"), "tools/promises/src/a.ts", "tools/plants/promises/a.ts"], reviewerLines: 2 }),
    ...preSplit(),
    expected: [],
    silentFor: ["stopper-path", "reviewers"],
  },
  {
    name: "the same rider with one reviewer line is red",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: ["tools/promises/src/a.ts"], reviewerLines: 1 }),
    ...preSplit(),
    expected: ["reviewers (pr)"],
    red: ["reviewers"],
  },
  {
    name: "the rider path in a PR with another unit id is red",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-04", paths: ["tools/promises/src/a.ts"], reviewerLines: 2 }),
    ...preSplit(),
    expected: ["stopper-path tools/promises/src/a.ts"],
    red: ["stopper-path"],
  },
  {
    name: "the rider path in a PR with no unit id is red",
    given: input({ kind: "module", place: "spec/syntax", paths: ["tools/promises/src/a.ts"], reviewerLines: 2 }),
    ...preSplit(),
    expected: ["stopper-path tools/promises/src/a.ts"],
  },
  {
    name: "the host with the wrong place does not admit the rider and its own scope no longer fits",
    given: input({ kind: "module", place: "lower/schema", unit: "A-03a", paths: ["tools/promises/src/a.ts", src("compiler/spec", "syntax/a.ts")], reviewerLines: 2 }),
    ...preSplit(),
    expected: ["stopper-path tools/promises/src/a.ts", "outside-scope compiler/spec/src/syntax/a.ts"],
  },
  {
    name: "a contract rider (another module's paths and the book) passes in its host, two reviewer lines",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [src("compiler/spec", "syntax/a.ts"), "compiler/base/src/findings/a.ts", BOOK], bookSections: [1], reviewerLines: 2 }),
    ...preSplit(),
    expected: [],
    silentFor: ["outside-scope", "book-section"],
  },
  {
    name: "a rider glob that covers the book path admits no line before the first section and no section that names no module",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [BOOK], bookSections: [-1, 26], reviewerLines: 2 }),
    ...preSplit(),
    expected: ["book-section arch/v3/interfaces.md#-1", "book-section arch/v3/interfaces.md#26"],
  },
  {
    name: "the host's own paths need no extra reviewer when no rider is used",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [src("compiler/spec", "syntax/a.ts")], reviewerLines: 1 }),
    ...preSplit(),
    expected: [],
    silentFor: ["reviewers"],
  },
  {
    name: "a path of the host's own module that a rider glob also covers is not a rider path: no extra reviewer",
    given: input({ kind: "module", place: "spec/model", unit: "A-11c", paths: [src("compiler/spec", "model/a.ts")], reviewerLines: 1 }),
    expected: [],
    silentFor: ["reviewers"],
  },
  {
    name: "the host's own source and the book section of its unit, with the rider covering the book, need no extra reviewer",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [src("compiler/spec", "syntax/a.ts"), BOOK], bookSections: [5], reviewerLines: 1 }),
    ...preSplit(),
    expected: [],
  },
  {
    name: "the contract rider paths in another PR are red",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-04", paths: ["compiler/base/src/findings/a.ts"], reviewerLines: 2 }),
    ...preSplit(),
    expected: ["outside-scope compiler/base/src/findings/a.ts"],
  },
  {
    name: "a rider never refuses a path of the PR's own scope (a stopper PR that is not the host)",
    given: input({ kind: "stopper", place: "tools/arch", unit: "S0-1b", paths: ["tools/gate/src/a.ts"], reviewerLines: 2 }),
    expected: [],
  },
  {
    name: "a rider does not lift the registry rule",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [src("compiler/cli", "registry/a.ts")], reviewerLines: 2 }),
    ...withRider("A-03a", "spec/syntax", ["compiler/cli/**"]),
    expected: ["registry-path compiler/cli/src/registry/a.ts"],
  },
  {
    name: "a rider does not lift the release rule",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: ["compiler/base/src/findings/a.ts"], reviewerLines: 2 }),
    ...preSplitUnreleased("base", "3.1"),
    expected: ["unreleased compiler/base/src/findings/a.ts"],
  },
  {
    name: "a stopper PR's rider admits a module source path that its globs cover (two reviewer lines)",
    given: input({ kind: "stopper", place: "tools/gate", unit: "S0-2a", paths: [src("compiler/base", "findings/a.ts")], reviewerLines: 2 }),
    ...withRider("S0-2a", "tools/gate", ["compiler/base/**"]),
    expected: [],
  },
  {
    name: "a rider glob on the book admits the section that names the row's place and not an unrelated section of the same diff",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [BOOK], bookSections: [1, 26], reviewerLines: 2 }),
    ...preSplit(),
    expected: ["book-section arch/v3/interfaces.md#26"],
  },
  {
    name: "a rider row whose place names a module without a unit admits every section that names that module",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [BOOK], bookSections: [1, 2], reviewerLines: 2 }),
    ...withRiderRows("A-03a", "spec/syntax", [{ place: "base", paths: [BOOK] }]),
    expected: [],
  },
  {
    name: "the book changed with no section declared stays red under a rider that covers the book",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [BOOK], bookSections: [], reviewerLines: 2 }),
    ...preSplit(),
    expected: ["book-section arch/v3/interfaces.md"],
  },
  {
    name: "a lifted book section is a use of the rider: one reviewer line is red",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [BOOK], bookSections: [1], reviewerLines: 1 }),
    ...preSplit(),
    expected: ["reviewers (pr)"],
  },
  {
    name: "a lifted book section is a use of the rider: two reviewer lines are silent",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [BOOK], bookSections: [1], reviewerLines: 2 }),
    ...preSplit(),
    expected: [],
  },
  {
    name: "two rider rows that cover the book: a section naming the place of either is admitted, one naming neither is not",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [BOOK], bookSections: [1, 2, 6, 26], reviewerLines: 2 }),
    ...preSplit([{ place: "expr", paths: [BOOK] }]),
    expected: ["book-section arch/v3/interfaces.md#2", "book-section arch/v3/interfaces.md#26"],
  },
  {
    name: "a contract PR: a rider that covers the book admits the section that names the row's place and not another",
    given: input({ kind: "contract", place: "runtime", unit: "X-9", paths: [BOOK], bookSections: [1, 24], reviewerLines: 2 }),
    ...withRiderRows("X-9", "runtime", [{ place: "base", paths: [BOOK] }]),
    expected: ["book-section arch/v3/interfaces.md#24"],
  },
  {
    name: "a contract PR: a lifted book section is a use of the rider, one reviewer line is red",
    given: input({ kind: "contract", place: "runtime", unit: "X-9", paths: [BOOK], bookSections: [1], reviewerLines: 1 }),
    ...withRiderRows("X-9", "runtime", [{ place: "base", paths: [BOOK] }]),
    expected: ["reviewers (pr)"],
  },
  {
    name: "a rider row is named by a heading in the form module/unit by the same test as the PR's own rule",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [BOOK], bookSections: [13, 12, 1], reviewerLines: 2 }),
    ...preSplit([{ place: "lower/access", paths: [BOOK] }]),
    expected: ["book-section arch/v3/interfaces.md#12"],
  },
  {
    name: "a rider row whose place is a module is named by a heading that carries the module as a prefix token",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [BOOK], bookSections: [12, 13, 26], reviewerLines: 2 }),
    ...withRiderRows("A-03a", "spec/syntax", [{ place: "lower", paths: [BOOK] }]),
    expected: ["book-section arch/v3/interfaces.md#26"],
  },
  {
    name: "the sections that stay red are listed in the order of bookSections, not sorted",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [BOOK], bookSections: [99, 2, 26], reviewerLines: 2 }),
    ...preSplit(),
    expected: ["book-section arch/v3/interfaces.md#99", "book-section arch/v3/interfaces.md#2", "book-section arch/v3/interfaces.md#26"],
  },
  {
    name: "a rider row whose place names the section lifts it only when that row covers the book: another row's cover does not count",
    given: input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [BOOK], bookSections: [1, 6], reviewerLines: 2 }),
    ...preSplit([{ place: "expr", paths: ["compiler/expr/**"] }]),
    expected: ["book-section arch/v3/interfaces.md#6"],
  },
  {
    name: "a gate hotfix keeps its own rule for the book under a rider that covers the book",
    given: input({ kind: "gate-hotfix", place: "tools/gate", unit: "S0-2a", paths: [BOOK], bookSections: [26], reviewerLines: 2 }),
    ...withRiderRows("S0-2a", "tools/gate", [{ place: "base", paths: [BOOK] }]),
    expected: [],
  },
  {
    name: "a rider that covers the registry does not lift the refusal of a gate hotfix",
    given: input({ kind: "gate-hotfix", place: "tools/gate", unit: "S0-2a", paths: [src("compiler/cli", "registry/rows.ts")], reviewerLines: 2 }),
    ...withRider("S0-2a", "tools/gate", ["compiler/cli/**"]),
    expected: ["not-gate-path compiler/cli/src/registry/rows.ts"],
  },
  {
    name: "a stopper PR changes the book by its class, with any sections or none, and a rider on the book changes nothing",
    given: input({ kind: "stopper", place: "tools/gate", unit: "S0-2a", paths: [BOOK], bookSections: [26, -1, 2], reviewerLines: 2 }),
    ...withRiderRows("S0-2a", "tools/gate", [{ place: "base", paths: [BOOK] }]),
    expected: [],
  },
  {
    name: "a stopper PR with no section declared and no rider earns no book finding",
    given: input({ kind: "stopper", place: "tools/gate", unit: "S0-2a", paths: [BOOK], bookSections: [], reviewerLines: 2 }),
    expected: [],
  },
  {
    name: "a rider that covers the registry does not lift it in a contract PR of a place cli does not import",
    given: input({ kind: "contract", place: "runtime", unit: "X-9", paths: [src("compiler/cli", "registry/rows.ts")], reviewerLines: 2 }),
    ...withRider("X-9", "runtime", ["compiler/cli/**"]),
    expected: ["outside-contract compiler/cli/src/registry/rows.ts"],
  },
  {
    name: "a rider that covers the registry does not lift the class refusal of a stopper PR for a registry file that is not a shell",
    given: input({ kind: "stopper", place: "tools/gate", unit: "S0-2a", paths: [src("compiler/cli", "registry/rows.ts")], reviewerLines: 2 }),
    ...withRider("S0-2a", "tools/gate", ["compiler/cli/**"]),
    expected: ["class-not-allowed compiler/cli/src/registry/rows.ts"],
  },
  {
    name: "a stopper PR still admits the shell of the registry by its own rule",
    given: input({ kind: "stopper", place: "tools/gate", unit: "S0-2a", paths: [src("compiler/cli", "registry/index.ts")], reviewerLines: 2 }),
    ...withRider("S0-2a", "tools/gate", ["compiler/cli/**"]),
    expected: [],
  },
  {
    name: "a stopper PR's rider does not admit a module source path that its globs do not cover",
    given: input({ kind: "stopper", place: "tools/gate", unit: "S0-2a", paths: ["compiler/base/src/findings/a.ts"], reviewerLines: 2 }),
    expected: ["class-not-allowed compiler/base/src/findings/a.ts"],
  },
];

const contractCases: readonly Case[] = [
  {
    name: "a contract PR: the module, its dependents' files and the book section that names it",
    given: input({ kind: "contract", place: "base", paths: [src("compiler/base", "findings/a.ts"), src("compiler/spec", "index.ts"), BOOK], bookSections: [1, 2] }),
    expected: [],
    silentFor: ["outside-contract", "stopper-path"],
  },
  {
    name: "a contract PR touching a module that does not import it is named",
    given: input({ kind: "contract", place: "base", paths: [src("compiler/base", "findings/a.ts"), src("packages/runtime", "index.ts")] }),
    expected: ["outside-contract packages/runtime/src/index.ts"],
    red: ["outside-contract"],
  },
  {
    name: "a contract PR that changes the book may change the design hash list with it (ST-132)",
    given: input({ kind: "contract", place: "base", paths: [BOOK, HASHES], bookSections: [1], briefScope: changes(BOOK, HASHES) }),
    expected: [],
    silentFor: ["outside-contract", "stopper-path"],
  },
  {
    name: "a contract PR that does not change the book is red for the design hash list alone (ST-132)",
    given: input({ kind: "contract", place: "base", paths: [src("compiler/base", "findings/a.ts"), HASHES], briefScope: changes(src("compiler/base", "findings/a.ts"), HASHES) }),
    expected: ["outside-contract arch/v3/design-files.sha256"],
    red: ["outside-contract"],
  },
  {
    name: "a contract PR that changes the book and the hash list is red for any other design file (ST-132)",
    given: input({ kind: "contract", place: "base", paths: [BOOK, HASHES, "arch/v3/work-units.json"], bookSections: [1], briefScope: changes(BOOK, HASHES, "arch/v3/work-units.json") }),
    expected: ["outside-contract arch/v3/work-units.json"],
    red: ["outside-contract"],
  },
  {
    name: "a module PR that adds a mark to its own book section may change the design hash list with it: the rule is the cause, not the kind (ST-132)",
    given: input({ kind: "module", place: "base", paths: [BOOK, HASHES], bookSections: [1], briefScope: changes(BOOK, HASHES) }),
    expected: [],
    silentFor: ["outside-scope", "design-hash-change"],
  },
  {
    name: "a module PR that changes the book at the section of another module is red for the section and for the hash list (ST-132)",
    given: input({ kind: "module", place: "base", paths: [BOOK, HASHES], bookSections: [22], briefScope: changes(BOOK, HASHES) }),
    expected: ["book-section arch/v3/interfaces.md#22", "outside-scope arch/v3/design-files.sha256"],
  },
  {
    name: "a stopper PR that changes a table of the design and the hash list may change both (ST-132)",
    given: input({ kind: "stopper", place: "tools/gate", unit: "S0-2a", reviewerLines: 2, paths: ["arch/v3/work-units.json", HASHES], briefScope: changes("arch/v3/work-units.json", HASHES) }),
    expected: [],
  },
  {
    name: "a stopper PR that changes the hash list and no design file is red: the list alone fixes nothing, in any kind (ST-132)",
    given: input({ kind: "stopper", place: "tools/gate", unit: "S0-2a", reviewerLines: 2, paths: [HASHES, "tools/arch/src/a.ts"], briefScope: changes(HASHES, "tools/arch/src/a.ts") }),
    expected: ["design-hash-change arch/v3/design-files.sha256"],
    red: ["design-hash-change"],
  },
  {
    name: "the order of the paths does not matter: the hash list before the book is as green (ST-132)",
    given: input({ kind: "contract", place: "base", paths: [HASHES, BOOK], bookSections: [1], briefScope: changes(HASHES, BOOK) }),
    expected: [],
  },
  {
    name: "a path that only looks like the hash list is not admitted by the book change (ST-132)",
    given: input({ kind: "contract", place: "base", paths: [BOOK, "arch/v3/design-files.sha256.bak", "arch/v2/design-files.sha256"], bookSections: [1], briefScope: changes(BOOK, "arch/v3/design-files.sha256.bak", "arch/v2/design-files.sha256") }),
    expected: ["outside-contract arch/v3/design-files.sha256.bak", "outside-contract arch/v2/design-files.sha256"],
    red: ["outside-contract"],
  },
  {
    name: "a path that looks like the book does not count as a change of the book (ST-132)",
    given: input({ kind: "contract", place: "base", paths: ["arch/v3/interfaces.md.bak", "arch/v2/interfaces.md", HASHES], briefScope: changes("arch/v3/interfaces.md.bak", "arch/v2/interfaces.md", HASHES) }),
    expected: ["outside-contract arch/v3/interfaces.md.bak", "outside-contract arch/v2/interfaces.md", "outside-contract arch/v3/design-files.sha256"],
    red: ["outside-contract"],
  },
  {
    name: "a contract PR that changes the book at a section of another unit is red for the section and for the hash list: no design file is fixed (ST-132)",
    given: input({ kind: "contract", place: "base/findings", paths: [BOOK, HASHES], bookSections: [2], reviewerLines: 1, briefScope: changes(BOOK, HASHES) }),
    expected: ["book-section arch/v3/interfaces.md#2", "outside-contract arch/v3/design-files.sha256"],
  },
  {
    name: "a gate hotfix that changes the book is judged on its own scope (ST-132)",
    given: input({ kind: "gate-hotfix", paths: [BOOK, HASHES], reviewerLines: 2, briefScope: changes(BOOK, HASHES) }),
    expected: ["not-gate-path arch/v3/interfaces.md", "not-gate-path arch/v3/design-files.sha256"],
  },
  {
    name: "a contract PR that deletes the design hash list with the book is red: only a change is admitted (ST-132)",
    given: input({ kind: "contract", place: "base", paths: [BOOK, HASHES], bookSections: [1], briefScope: changes(BOOK, [HASHES, "D"]) }),
    expected: ["outside-contract arch/v3/design-files.sha256"],
    red: ["outside-contract"],
  },
  {
    name: "a contract PR that adds the design hash list (a rename shows as a delete and an add) is red (ST-132)",
    given: input({ kind: "contract", place: "base", paths: [BOOK, HASHES], bookSections: [1], briefScope: changes(BOOK, [HASHES, "A"]) }),
    expected: ["outside-contract arch/v3/design-files.sha256"],
    red: ["outside-contract"],
  },
  {
    name: "a contract PR that swaps the design hash list for another kind of file (type change) is red (ST-132)",
    given: input({ kind: "contract", place: "base", paths: [BOOK, HASHES], bookSections: [1], briefScope: changes(BOOK, [HASHES, "T"]) }),
    expected: ["outside-contract arch/v3/design-files.sha256"],
    red: ["outside-contract"],
  },
  {
    name: "a contract PR that deletes the book is red, and the hash list with it, whatever the sections say (ST-132)",
    given: input({ kind: "contract", place: "base", paths: [BOOK, HASHES], bookSections: [1], briefScope: changes([BOOK, "D"], HASHES) }),
    expected: ["outside-contract arch/v3/interfaces.md", "outside-contract arch/v3/design-files.sha256"],
    red: ["outside-contract"],
  },
  {
    name: "a contract PR that adds the book is red, and the hash list with it (ST-132)",
    given: input({ kind: "contract", place: "base", paths: [BOOK, HASHES], bookSections: [1], briefScope: changes([BOOK, "A"], HASHES) }),
    expected: ["outside-contract arch/v3/interfaces.md", "outside-contract arch/v3/design-files.sha256"],
  },
  {
    name: "a contract PR that swaps the book for another kind of file (type change) is red, and the hash list with it (ST-132)",
    given: input({ kind: "contract", place: "base", paths: [BOOK, HASHES], bookSections: [1], briefScope: changes([BOOK, "T"], HASHES) }),
    expected: ["outside-contract arch/v3/interfaces.md", "outside-contract arch/v3/design-files.sha256"],
    red: ["outside-contract"],
  },
  {
    name: "a contract PR whose file changes miss the row of the hash list admits no hash list: a missing row is not a change (ST-132)",
    given: input({ kind: "contract", place: "base", paths: [BOOK, HASHES], bookSections: [1], briefScope: changes(BOOK) }),
    expected: ["outside-contract arch/v3/design-files.sha256"],
    red: ["outside-contract"],
  },
  {
    name: "a contract PR whose file changes miss the row of the book admits no hash list either (ST-132)",
    given: input({ kind: "contract", place: "base", paths: [BOOK, HASHES], bookSections: [1], briefScope: changes(HASHES) }),
    expected: ["outside-contract arch/v3/design-files.sha256"],
    red: ["outside-contract"],
  },
  {
    name: "a contract PR that deletes the book with no hash list in it is red as well (ST-132)",
    given: input({ kind: "contract", place: "base", paths: [BOOK], bookSections: [1], briefScope: changes([BOOK, "D"]) }),
    expected: ["outside-contract arch/v3/interfaces.md"],
    red: ["outside-contract"],
  },
  {
    name: "a contract PR that swaps the book (type change) with no hash list in it is red as well (ST-132)",
    given: input({ kind: "contract", place: "base", paths: [BOOK], bookSections: [1], briefScope: changes([BOOK, "T"]) }),
    expected: ["outside-contract arch/v3/interfaces.md"],
  },
  {
    name: "a contract PR that adds the book with no hash list in it is red as well (ST-132)",
    given: input({ kind: "contract", place: "base", paths: [BOOK], bookSections: [1], briefScope: changes([BOOK, "A"]) }),
    expected: ["outside-contract arch/v3/interfaces.md"],
    red: ["outside-contract"],
  },
  {
    name: "a module PR that deletes the book is judged as before: the status rule is the contract PR's alone (ST-132)",
    given: input({ kind: "module", place: "base", paths: [BOOK], bookSections: [1], briefScope: changes([BOOK, "D"]) }),
    expected: [],
  },
  {
    name: "a stopper PR that deletes the hash list is red although its class allows the path (ST-132)",
    given: input({ kind: "stopper", place: "tools/gate", unit: "S0-2a", reviewerLines: 2, paths: ["arch/v3/work-units.json", HASHES], briefScope: changes("arch/v3/work-units.json", [HASHES, "D"]) }),
    expected: ["design-hash-change arch/v3/design-files.sha256"],
    red: ["design-hash-change"],
  },
  {
    name: "a stopper PR that adds the hash list is red as well (ST-132)",
    given: input({ kind: "stopper", place: "tools/gate", unit: "S0-2a", reviewerLines: 2, paths: ["arch/v3/work-units.json", HASHES], briefScope: changes("arch/v3/work-units.json", [HASHES, "A"]) }),
    expected: ["design-hash-change arch/v3/design-files.sha256"],
  },
  {
    name: "a stopper PR whose file changes do not name the hash list is red for it (ST-132)",
    given: input({ kind: "stopper", place: "tools/gate", unit: "S0-2a", reviewerLines: 2, paths: ["arch/v3/work-units.json", HASHES], briefScope: changes("arch/v3/work-units.json") }),
    expected: ["design-hash-change arch/v3/design-files.sha256"],
  },
  {
    name: "a stopper PR whose only design file is deleted fixes nothing: the hash list is red (ST-132)",
    given: input({ kind: "stopper", place: "tools/gate", unit: "S0-2a", reviewerLines: 2, paths: ["arch/v3/work-units.json", HASHES], briefScope: changes(["arch/v3/work-units.json", "D"], HASHES) }),
    expected: ["design-hash-change arch/v3/design-files.sha256"],
  },
  {
    name: "a stopper PR with no file changes at all keeps the answer of its kind for the hash list: green, as before (ST-132)",
    given: input({ kind: "stopper", place: "tools/gate", unit: "S0-2a", reviewerLines: 2, paths: [HASHES] }),
    expected: [],
    silentFor: ["design-hash-change"],
  },
  {
    name: "a stopper PR whose only design file is added fixes nothing: the hash list is red (ST-132)",
    given: input({ kind: "stopper", place: "tools/gate", unit: "S0-2a", reviewerLines: 2, paths: ["arch/v3/work-units.json", HASHES], briefScope: changes(["arch/v3/work-units.json", "A"], HASHES) }),
    expected: ["design-hash-change arch/v3/design-files.sha256"],
    red: ["design-hash-change"],
  },
  {
    name: "a stopper PR whose only design file is swapped (type change) fixes nothing: the hash list is red (ST-132)",
    given: input({ kind: "stopper", place: "tools/gate", unit: "S0-2a", reviewerLines: 2, paths: ["arch/v3/work-units.json", HASHES], briefScope: changes(["arch/v3/work-units.json", "T"], HASHES) }),
    expected: ["design-hash-change arch/v3/design-files.sha256"],
  },
  {
    name: "a stopper PR that swaps the hash list (type change) is red (ST-132)",
    given: input({ kind: "stopper", place: "tools/gate", unit: "S0-2a", reviewerLines: 2, paths: ["arch/v3/work-units.json", HASHES], briefScope: changes("arch/v3/work-units.json", [HASHES, "T"]) }),
    expected: ["design-hash-change arch/v3/design-files.sha256"],
  },
  {
    name: "a module PR that deletes the book fixes nothing: the hash list is red with it (ST-132)",
    given: input({ kind: "module", place: "base", reviewerLines: 2, paths: [BOOK, HASHES], bookSections: [1], briefScope: changes([BOOK, "D"], HASHES) }),
    expected: ["outside-scope arch/v3/design-files.sha256"],
  },
  {
    name: "a carry PR that changes the hash list and no design file is red although its scope allows every path (ST-132)",
    given: input({ kind: "carry", reviewerLines: 2, paths: [HASHES], briefScope: changes(HASHES) }),
    expected: ["design-hash-change arch/v3/design-files.sha256"],
  },
  {
    name: "a carry PR that deletes the hash list is red although its scope allows every path (ST-132)",
    given: input({ kind: "carry", reviewerLines: 2, paths: ["arch/v3/work-units.json", HASHES], briefScope: changes("arch/v3/work-units.json", [HASHES, "D"]) }),
    expected: ["design-hash-change arch/v3/design-files.sha256"],
  },
  {
    name: "a contract PR whose file changes are not known admits no hash list: the book alone keeps its old rule (ST-132)",
    given: input({ kind: "contract", place: "base", paths: [BOOK, HASHES], bookSections: [1] }),
    expected: ["outside-contract arch/v3/design-files.sha256"],
  },
  {
    name: "a contract PR carries no stopper path",
    given: input({ kind: "contract", place: "base", paths: ["tools/arch/src/a.ts", "architecture.json"] }),
    expected: ["stopper-path tools/arch/src/a.ts", "stopper-path architecture.json"],
  },
  {
    name: "a contract PR for conformance does not take its sub-module reference as its own",
    given: input({ kind: "contract", place: "conformance", paths: [src("conformance", "a.ts"), src("conformance/reference", "a.ts")] }),
    expected: ["outside-contract conformance/reference/src/a.ts"],
  },
  {
    name: "the dependents of a contract are the modules that import it directly, not those that reach it through another",
    given: input({ kind: "contract", place: "base", paths: [src("packages/hosts/next", "index.ts")] }),
    expected: ["outside-contract packages/hosts/next/src/index.ts"],
  },
  {
    name: "a book section of another module is refused in a contract PR",
    given: input({ kind: "contract", place: "runtime", paths: [BOOK], bookSections: [22, 24] }),
    expected: ["book-section arch/v3/interfaces.md#24"],
  },
  {
    name: "the registry is a dependent of a contract change like any module: cli imports base, so its registry is in scope",
    given: input({ kind: "contract", place: "base", paths: [src("compiler/cli", "registry/a.ts")] }),
    expected: [],
  },
  {
    name: "the legal fixture with the book section of another unit instead of its own is red",
    given: input({ kind: "contract", place: "base/findings", paths: [src("compiler/base", "findings/index.ts"), src("compiler/expr", "index.ts"), BOOK], bookSections: [2], reviewerLines: 1 }),
    expected: ["book-section arch/v3/interfaces.md#2"],
  },
  {
    name: "a contract PR of cli changes the registry: the owner of the path is the module of the place",
    given: input({ kind: "contract", place: "cli", paths: [src("compiler/cli", "registry/rows.ts")] }),
    expected: [],
  },
  {
    name: "a book section that the book does not have names nothing",
    given: input({ kind: "contract", place: "base", paths: [BOOK], bookSections: [1, 99] }),
    expected: ["book-section arch/v3/interfaces.md#99"],
  },
  {
    name: "a contract PR for a unit may not take a section that names another unit",
    given: input({ kind: "contract", place: "base/findings", paths: [BOOK], bookSections: [2] }),
    expected: ["book-section arch/v3/interfaces.md#2"],
  },
];

const otherKindCases: readonly Case[] = [
  {
    name: "a stopper PR: every allowed class, with two reviewer lines",
    given: input({
      kind: "stopper",
      reviewerLines: 2,
      paths: [
        "tools/arch/src/x.ts", "plan/briefs/S0-2a.yaml", "arch/v3/gate-data.json", BOOK, "plan/dates.json", "docs/rules/x.md", "architecture.json",
        "compiler/base/SPEC.md", "compiler/base/tsconfig.json", "compiler/package.json", "compiler/base/src/index.ts", "compiler/lower/src/schema/index.ts",
        "conformance/src/__tests__/a.test.ts", "bindings.yaml", ".github/workflows/ci.yml",
      ],
    }),
    expected: [],
    silentFor: ["class-not-allowed", "reviewers"],
  },
  {
    name: "a stopper PR may not take data, frozen or module source paths, and the class list is closed",
    given: input({ kind: "stopper", reviewerLines: 2, paths: ["labs/a.json", "samples/a.json", "legacy/spec-tools/a.ts", "compiler/base/src/findings/a.ts", "somewhere/else.txt"] }),
    expected: [
      "class-not-allowed labs/a.json",
      "class-not-allowed samples/a.json",
      "class-not-allowed legacy/spec-tools/a.ts",
      "class-not-allowed compiler/base/src/findings/a.ts",
      "class-not-allowed somewhere/else.txt",
    ],
    red: ["class-not-allowed"],
  },
  {
    name: "a folder that is not a unit of the module has no shell file",
    given: input({ kind: "stopper", reviewerLines: 2, paths: [src("compiler/base", "notaunit/index.ts")] }),
    expected: ["class-not-allowed compiler/base/src/notaunit/index.ts"],
  },
  {
    name: "a stopper PR with one reviewer line is red",
    given: input({ kind: "stopper", reviewerLines: 1, paths: ["tools/arch/src/x.ts"] }),
    expected: ["reviewers (pr)"],
  },
  {
    name: "a gate-hotfix touching only gate paths, two reviewer lines",
    given: input({ kind: "gate-hotfix", reviewerLines: 2, paths: ["tools/gate/src/a.ts", "tools/shared/src/b.ts", ".github/workflows/pr-gate.yml", "bindings.yaml"] }),
    expected: [],
    silentFor: ["not-gate-path"],
  },
  {
    name: "a gate-hotfix touching compiler/ or another tool is named",
    given: input({ kind: "gate-hotfix", reviewerLines: 2, paths: ["compiler/base/src/a.ts", "tools/arch/src/a.ts"] }),
    expected: ["not-gate-path compiler/base/src/a.ts", "not-gate-path tools/arch/src/a.ts"],
    red: ["not-gate-path"],
  },
  {
    name: "a gate-hotfix with one reviewer line is red",
    given: input({ kind: "gate-hotfix", reviewerLines: 1, paths: ["tools/gate/src/a.ts"] }),
    expected: ["reviewers (pr)"],
  },
  {
    name: "a frozen-security-fix: frozen paths and their test, two reviewer lines",
    given: input({ kind: "frozen-security-fix", reviewerLines: 2, paths: ["legacy/spec-tools/lib/a.ts", "legacy/spec-tools/lib/__tests__/a.test.ts"] }),
    expected: [],
    silentFor: ["fix-scope", "security-fix-test", "reviewers"],
  },
  {
    name: "a frozen-security-fix may carry a test that is not in a frozen tree",
    given: input({ kind: "frozen-security-fix", reviewerLines: 2, paths: ["legacy/spec-tools/lib/a.ts", src("compiler/base", "__tests__/a.test.ts")] }),
    expected: [],
  },
  {
    name: "a frozen-security-fix may not touch a module or stopper path, needs a test and two reviewers",
    given: input({ kind: "frozen-security-fix", reviewerLines: 1, paths: ["legacy/spec-tools/lib/a.ts", "compiler/base/src/a.ts", "tools/arch/src/a.ts"] }),
    expected: ["fix-scope compiler/base/src/a.ts", "fix-scope tools/arch/src/a.ts", "reviewers (pr)", "security-fix-test (pr)"],
    red: ["fix-scope", "reviewers", "security-fix-test"],
  },
  {
    name: "a wiring PR: the registry, the brief and the record of its unit, nothing else",
    given: input({ kind: "wiring", unit: "W-1", paths: [src("compiler/cli", "registry/rows.ts"), "plan/briefs/W-1.yaml", "records/W-1.json"] }),
    expected: [],
    silentFor: ["wiring-path", "wiring-step-row", "registry-path"],
  },
  {
    name: "a wiring PR may not edit a row of the stages: architecture.json and gate-data.json are named",
    given: input({ kind: "wiring", unit: "W-1", paths: [src("compiler/cli", "registry/rows.ts"), "architecture.json", "arch/v3/gate-data.json"] }),
    expected: ["wiring-step-row architecture.json", "wiring-step-row arch/v3/gate-data.json"],
    red: ["wiring-step-row"],
  },
  {
    name: "a wiring PR with the YAML brief and the plan of its unit, and those of another",
    given: input({ kind: "wiring", unit: "W-1", paths: ["plan/briefs/W-1.yaml", "plan/plans/W-1.yaml", "plan/briefs/W-2.yaml"] }),
    expected: ["wiring-path plan/briefs/W-2.yaml"],
  },
  {
    name: "a wiring PR may touch no other path: not the node, another unit's brief or record, or the registry directory itself",
    given: input({ kind: "wiring", unit: "W-1", paths: ["compiler/cli/src/node/a.ts", "tools/gate/src/a.ts", "plan/briefs/W-2.yaml", "records/W-2.json", "compiler/cli/src/registry"] }),
    expected: [
      "wiring-path compiler/cli/src/node/a.ts", "wiring-path tools/gate/src/a.ts", "wiring-path plan/briefs/W-2.yaml", "wiring-path records/W-2.json",
      "wiring-path compiler/cli/src/registry",
    ],
    red: ["wiring-path"],
  },
  {
    name: "a rider does not widen a wiring PR: a path of the rider is still red",
    given: input({ kind: "wiring", place: "tools/gate", unit: "S0-2c", paths: ["tools/gate/src/a.ts"], reviewerLines: 2 }),
    ...withRider("S0-2c", "tools/gate", ["tools/gate/**"]),
    expected: ["wiring-path tools/gate/src/a.ts"],
    red: ["wiring-path"],
  },
  {
    name: "a wiring PR that names no unit has no brief or record to carry",
    given: input({ kind: "wiring", paths: ["plan/briefs/W-1.yaml", "records/W-1.json"] }),
    expected: ["wiring-path plan/briefs/W-1.yaml", "wiring-path records/W-1.json"],
  },
  {
    name: "a carry PR is judged by gate carry: gate pr-scope asks no path rule of it, and its size class is carry",
    given: input({ kind: "carry", paths: ["packages/adapters/postgrest/src/a.ts"], changedLines: 9000, sizeClass: "carry" }),
    expected: [],
    silentFor: ["kind-not-built"],
  },
  ...(["docs", "legacy-removal"] as const).map(
    (kind): Case => ({
      name: `kind ${kind}: red, its scope rule is not built yet`,
      given: input({ kind, paths: ["docs/rules/x.md"] }),
      expected: ["kind-not-built (pr)"],
      red: ["kind-not-built"],
    }),
  ),
];

const releaseAndSizeCases: readonly Case[] = [
  {
    name: "a path of a module whose row is 3.1 and not released is named",
    given: input({ kind: "module", place: "lower/schema", paths: [src("compiler/lower", "schema/a.ts")] }),
    table: withRelease("lower", "3.1"),
    expected: ["unreleased compiler/lower/src/schema/a.ts"],
    red: ["unreleased"],
  },
  {
    name: "the tests of such a module are held as well; its SPEC.md is not",
    given: input({ kind: "module", place: "lower/schema", paths: [src("compiler/lower", "schema/__tests__/a.test.ts"), "compiler/lower/SPEC.md"] }),
    table: withRelease("lower", "3.1"),
    expected: ["unreleased compiler/lower/src/schema/__tests__/a.test.ts"],
  },
  {
    name: "the same PR is silent once the module is named as released",
    given: input({ kind: "module", place: "lower/schema", paths: [src("compiler/lower", "schema/a.ts")], released: ["lower"] }),
    table: withRelease("lower", "3.1"),
    expected: [],
    silentFor: ["unreleased"],
  },
  {
    name: "a normal PR of 1,800 changed lines passes and of 1,801 is red",
    given: input({ kind: "stopper", reviewerLines: 2, paths: ["tools/arch/src/x.ts"], changedLines: 1801 }),
    expected: ["size (pr)"],
    red: ["size"],
  },
  {
    name: "a normal PR of exactly 1,800 passes",
    given: input({ kind: "stopper", reviewerLines: 2, paths: ["tools/arch/src/x.ts"], changedLines: 1800 }),
    expected: [],
    silentFor: ["size"],
  },
  ...(["documents", "data", "carry"] as const).map(
    (sizeClass): Case => ({
      name: `a PR of size class ${sizeClass} may exceed 1,800 lines`,
      given: input({ kind: "stopper", reviewerLines: 2, paths: ["tools/arch/src/x.ts"], changedLines: 9000, sizeClass }),
      expected: [],
    }),
  ),
  {
    name: "path findings come before the findings about the PR as a whole, in this order: reviewers, size",
    given: input({ kind: "stopper", reviewerLines: 0, paths: ["labs/a.json"], changedLines: 2000 }),
    expected: ["class-not-allowed labs/a.json", "reviewers (pr)", "size (pr)"],
  },
];

const all: readonly Case[] = [...moduleCases, ...riderCases, ...contractCases, ...otherKindCases, ...releaseAndSizeCases];

describe("gate pr-scope (brief S0-2a, 4.3)", () => {
  it.each(all.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    expect(brief(scope(c.given, c.table, c.riders))).toEqual(c.expected);
  });

  it("has a red case and a silent case for every rule it knows (the rule list is data)", () => {
    const red = new Set(all.flatMap((c) => c.red ?? []));
    const silent = new Set(all.flatMap((c) => c.silentFor ?? []));
    expect([...scopeRuleIds].filter((id) => !red.has(id))).toEqual([]);
    expect([...scopeRuleIds].filter((id) => !silent.has(id))).toEqual([]);
    expect([...red, ...silent].filter((id) => !scopeRuleIds.some((rule) => rule === id))).toEqual([]);
  });

  it("refuses to run on a place that is not in the table or is missing where it is required", () => {
    expect(() => scope(input({ kind: "module", place: "nowhere", paths: [] }))).toThrow(/place/);
    expect(() => scope(input({ kind: "module", place: "base/nothing", paths: [] }))).toThrow(/place/);
    expect(() => scope(input({ kind: "contract", paths: [] }))).toThrow(/place/);
    expect(() => scope(input({ kind: "module", paths: [] }))).toThrow(/place/);
  });

  it("reports the offending path in the message of every finding", () => {
    const [finding] = scope(input({ kind: "module", place: "base", paths: ["compiler/expr/src/index.ts"] }));
    expect(finding?.message).toContain("compiler/expr/src/index.ts");
  });
});

describe("a rider row that covers the book names a place of the table (brief ST-29, 4.2 rule 6)", () => {
  const stray = (paths: readonly string[], host = "A-03a") => withRiderRows(host, "spec/syntax", [{ place: "tools/nowhere", paths }]);
  const run = (given: ScopeInput, pair: ReturnType<typeof stray>): string[] => brief(scope(given, pair.table, pair.riders));

  it("stops a module PR of the host", () => {
    expect(() => run(input({ kind: "module", place: "spec/syntax", unit: "A-03a" }), stray([BOOK]))).toThrow("place tools/nowhere is not in the table");
  });

  it("stops a kind with no scope rule yet, before kind-not-built", () => {
    expect(() => run(input({ kind: "docs", place: "spec/syntax", unit: "A-03a" }), stray([BOOK]))).toThrow("place tools/nowhere is not in the table");
  });

  it("does not stop when the row does not cover the book", () => {
    expect(run(input({ kind: "module", place: "spec/syntax", unit: "A-03a" }), stray(["tools/nowhere/**"]))).toEqual([]);
  });

  it("reports a row that gate-data.json does not know before it resolves the place of a row", () => {
    const pair = stray([BOOK]);
    expect(() => scope(input({ kind: "module", place: "spec/syntax", unit: "A-03a" }), architecture, pair.riders)).toThrow("rider row X-0 is not in gate-data.json");
  });

  it("does not stop when the row belongs to another host", () => {
    expect(run(input({ kind: "module", place: "spec/syntax", unit: "A-03a" }), stray([BOOK], "A-04"))).toEqual([]);
  });
});

describe("a rider never lifts the registry (brief ST-29, 4.1 rule 3)", () => {
  it("keeps the message of the registry finding in a module PR", () => {
    const pair = withRider("A-03a", "spec/syntax", ["compiler/cli/**"]);
    const [found] = scope(input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [src("compiler/cli", "registry/a.ts")], reviewerLines: 2 }), pair.table, pair.riders);
    expect(found?.message).toMatch(/only a wiring PR may change it$/);
  });
});

describe("a record file under gate pr-scope (brief S0-2b4a, 4.3)", () => {
  const RECORD = "records/S0-2b4a.json";
  const two = { reviewerLines: 2 } as const;
  const run = (given: ScopeInput): string[] => brief(scope(given));

  it.each([
    ["module", { kind: "module", place: "base" }],
    ["contract", { kind: "contract", place: "base" }],
    ["stopper", { kind: "stopper" }],
    ["gate-hotfix", { kind: "gate-hotfix" }],
  ] as const)("is alone in a PR of kind %s and earns nothing", (_kind, kind) => {
    expect(run(input({ ...kind, ...two, paths: [RECORD], changedLines: 0 }))).toEqual([]);
  });

  it("earns, under frozen-security-fix, only the rule on the whole PR that wants a test path, and nothing beside a test path", () => {
    const given = { kind: "frozen-security-fix", ...two, changedLines: 0 } as const;
    expect(run(input({ ...given, paths: [RECORD] }))).toEqual(["security-fix-test (pr)"]);
    expect(run(input({ ...given, paths: [RECORD, "legacy/spec-tools/lib/__tests__/a.test.ts"] }))).toEqual([]);
  });

  it.each([
    ["module", { kind: "module", place: "base" }, "labs/a.json", "outside-scope labs/a.json"],
    ["contract", { kind: "contract", place: "base" }, "labs/a.json", "outside-contract labs/a.json"],
    ["stopper", { kind: "stopper" }, "labs/a.json", "class-not-allowed labs/a.json"],
    ["gate-hotfix", { kind: "gate-hotfix" }, "README.md", "not-gate-path README.md"],
    ["frozen-security-fix", { kind: "frozen-security-fix" }, "compiler/base/src/a.ts", "fix-scope compiler/base/src/a.ts"],
  ] as const)("leaves the finding of a red path of kind %s as it was, once, beside a record", (_kind, kind, red, expected) => {
    const test = kind.kind === "frozen-security-fix" ? ["legacy/spec-tools/lib/__tests__/a.test.ts"] : [];
    expect(run(input({ ...kind, ...two, paths: [RECORD, red, ...test], changedLines: 0 }))).toEqual([expected]);
  });

  it("does not raise the reviewers because a rider row covers the record path, and never counts it as admitted by a rider", () => {
    const pair = withRider("A-03a", "spec/syntax", ["records/**"]);
    const given = input({ kind: "module", place: "spec/syntax", unit: "A-03a", paths: [RECORD], reviewerLines: 0, changedLines: 0 });
    expect(brief(scope(given, pair.table, pair.riders))).toEqual([]);
  });

  it("keeps refusing a kind with no scope rule as a whole", () => {
    expect(run(input({ kind: "docs", ...two, paths: [RECORD], changedLines: 0 }))).toEqual(["kind-not-built (pr)"]);
  });
});

describe("a frozen-security-fix PR and the brief of its own unit (ST-111, item 1)", () => {
  const FROZEN = "docs/package-lock.json";
  const TEST = "tools/arch/src/__tests__/main.test.ts";
  const fix = (paths: string[], over: Partial<ScopeInput> = {}): string[] => brief(scope(input({ kind: "frozen-security-fix", unit: "ST-900", reviewerLines: 2, paths, ...over })));

  it("allows the brief of the unit of the PR beside the frozen path and its test", () => {
    expect(fix([FROZEN, TEST, "plan/briefs/ST-900.yaml"])).toEqual([]);
  });

  it("allows the brief of the unit of the PR, with the record of the PR too", () => {
    expect(fix([FROZEN, TEST, "plan/briefs/ST-900.yaml", "records/ST-900.json"])).toEqual([]);
  });

  it("allows the YAML brief and the plan of the unit of the PR, and of no other", () => {
    expect(fix([FROZEN, TEST, "plan/briefs/ST-900.yaml", "plan/plans/ST-900.yaml"])).toEqual([]);
    expect(fix([FROZEN, TEST, "plan/briefs/ST-901.yaml"])).toEqual(["fix-scope plan/briefs/ST-901.yaml"]);
  });

  it("names the brief of another unit", () => {
    expect(fix([FROZEN, TEST, "plan/briefs/ST-901.yaml"])).toEqual(["fix-scope plan/briefs/ST-901.yaml"]);
  });

  it.each([
    "plan/briefs/ST-9000.yaml",
    "plan/briefs/ST-90.yaml",
    "plan/briefs/ST-900.yaml.bak",
    "docs/handoffs/ST-900.txt",
    "docs/handoffs/sub/ST-900.md",
    "plan/briefs/README.yaml",
    "plan/briefs/st-900.yaml",
    "plan/briefs/ST-900.yaml/x",
    "docs/handoffs/x/../ST-900.md",
  ])("names %s: only plan/briefs/<unit>.yaml is the brief of the unit", (path) => {
    expect(fix([FROZEN, TEST, path])).toEqual([`fix-scope ${path}`]);
  });

  it("takes the unit as a text, not as a pattern", () => {
    expect(fix([FROZEN, TEST, "plan/briefs/ST-1x1.yaml"], { unit: "ST-1.1" })).toEqual(["fix-scope plan/briefs/ST-1x1.yaml"]);
    expect(fix([FROZEN, TEST, "plan/briefs/ST-1.1.yaml"], { unit: "ST-1.1" })).toEqual([]);
    expect(fix([FROZEN, TEST, "plan/briefs/ST-9.yaml"], { unit: "ST-*" })).toEqual(["fix-scope plan/briefs/ST-9.yaml"]);
  });

  it("names every brief when the input has no unit", () => {
    const given = input({ kind: "frozen-security-fix", reviewerLines: 2, paths: [FROZEN, TEST, "plan/briefs/ST-900.yaml", "plan/briefs/undefined.yaml"] });
    expect(brief(scope(given))).toEqual(["fix-scope plan/briefs/ST-900.yaml", "fix-scope plan/briefs/undefined.yaml"]);
  });

  it("still names the paths that are neither frozen, nor a test, nor the brief of the unit", () => {
    expect(fix([FROZEN, TEST, "plan/briefs/ST-900.yaml", "tools/arch/src/main.ts", "docs/known-gaps.md"])).toEqual(["fix-scope tools/arch/src/main.ts", "fix-scope docs/known-gaps.md"]);
  });

  it("does not take the brief for a test path: a PR with a brief and no test still wants a test", () => {
    expect(fix([FROZEN, "plan/briefs/ST-900.yaml"])).toEqual(["security-fix-test (pr)"]);
  });

  it("still wants two reviewer lines and a test path, as for every frozen-security-fix (item 9 of the brief: the hook does not take these over)", () => {
    expect(fix([FROZEN, "plan/briefs/ST-900.yaml"], { reviewerLines: 1 })).toEqual(["reviewers (pr)", "security-fix-test (pr)"]);
    expect(fix([FROZEN, TEST, "plan/briefs/ST-900.yaml"], { reviewerLines: 1 })).toEqual(["reviewers (pr)"]);
    expect(fix([FROZEN, "plan/briefs/ST-900.yaml"], { reviewerLines: 0 })).toEqual(["reviewers (pr)", "security-fix-test (pr)"]);
  });

  it("keeps the answer for the other kinds: a module or a contract does not take a brief when the input has no file changes, and a gate-hotfix and a stopper do", () => {
    const answer = (given: Partial<ScopeInput> & Pick<ScopeInput, "kind">): string[] =>
      brief(scope(input({ unit: "ST-900", reviewerLines: 2, paths: ["plan/briefs/ST-900.yaml"], ...given })));
    expect(answer({ kind: "module", place: "base" })).toEqual(["outside-scope plan/briefs/ST-900.yaml"]);
    expect(answer({ kind: "contract", place: "base" })).toEqual(["outside-contract plan/briefs/ST-900.yaml"]);
    expect(answer({ kind: "gate-hotfix" })).toEqual([]);
    expect(answer({ kind: "gate-hotfix", paths: ["plan/briefs/ST-901.yaml", "docs/handoffs/ST-900.md"] })).toEqual(["not-gate-path plan/briefs/ST-901.yaml", "not-gate-path docs/handoffs/ST-900.md"]);
    expect(answer({ kind: "stopper" })).toEqual([]);
    expect(answer({ kind: "docs" })).toEqual(["kind-not-built (pr)"]);
  });
});

describe("a PR of every kind that fixes a design file the scope of its kind allows may change the hash list with it (ST-132)", () => {
  const TABLE = "arch/v3/work-units.json";
  const refused = (rule: string): readonly string[] => [`${rule} ${TABLE}`, `${rule} ${HASHES}`];
  /** The kind, the PR it declares, the paths it changes, and what `gate pr-scope` answers: green where the scope of the kind allows the file, otherwise the refusal of the file and of the list with it. */
  const matrix: readonly (readonly [string, Parameters<typeof input>[0], readonly string[]])[] = [
    ["stopper", { kind: "stopper", place: "tools/gate", unit: "S0-2a" }, []],
    ["carry", { kind: "carry" }, []],
    ["module", { kind: "module", place: "base" }, refused("outside-scope")],
    ["contract", { kind: "contract", place: "base" }, refused("outside-contract")],
    ["gate-hotfix", { kind: "gate-hotfix" }, refused("not-gate-path")],
    ["frozen-security-fix", { kind: "frozen-security-fix" }, [...refused("fix-scope"), "security-fix-test (pr)"]],
    ["wiring", { kind: "wiring" }, refused("wiring-path")],
    ["sample", { kind: "sample", place: "labs" }, refused("outside-scope")],
    ["docs", { kind: "docs" }, ["kind-not-built (pr)"]],
    ["legacy-removal", { kind: "legacy-removal" }, ["kind-not-built (pr)"]],
  ];
  it.each(matrix)("%s", (_kind, given, expected) => {
    expect(brief(scope(input({ ...given, reviewerLines: 2, paths: [TABLE, HASHES], briefScope: changes(TABLE, HASHES) })))).toEqual(expected);
  });
});

describe("a module or contract PR carries the brief of its own unit and a new known gap (ST-142)", () => {
  const UNIT = "ST-900";
  const BRIEF = `plan/briefs/${UNIT}.yaml`;
  const GAP = "docs/known-gaps/some-gap.md";
  /** A path that neither kind allows for the place `base`. */
  const OUTSIDE = "packages/runtime/src/index.ts";
  const kinds = [
    ["module", "outside-scope"],
    ["contract", "outside-contract"],
  ] as const;
  type Row = string | readonly [string, "A" | "M" | "D" | "T"];
  const judge = (kind: "module" | "contract", rows: readonly Row[], over: Partial<ScopeInput> = {}): string[] =>
    brief(scope(input({ kind, place: "base", unit: UNIT, paths: rows.map((r) => (typeof r === "string" ? r : r[0])), briefScope: changes(...rows), ...over })));

  describe.each(kinds)("%s", (kind, rule) => {
    it("takes the brief of its own unit when it is added", () => {
      expect(judge(kind, [[BRIEF, "A"]])).toEqual([]);
    });
    it("takes a new known gap when it is added, whatever its name", () => {
      expect(judge(kind, [[GAP, "A"]])).toEqual([]);
      expect(judge(kind, [["docs/known-gaps/other.md", "A"]])).toEqual([]);
    });
    it("takes both with a path that its scope allows, the book section and the hash list: the answer for the other paths does not change", () => {
      const own = kind === "module" ? src("compiler/base", "findings/a.ts") : "compiler/base/SPEC.md";
      expect(judge(kind, [[BRIEF, "A"], [GAP, "A"], own, BOOK, HASHES], { bookSections: [1] })).toEqual(judge(kind, [own, BOOK, HASHES], { bookSections: [1] }));
    });
    it("keeps the red of a path outside the scope next to them", () => {
      expect(judge(kind, [[BRIEF, "A"], [GAP, "A"], OUTSIDE])).toEqual([`${rule} ${OUTSIDE}`]);
    });
    it.each([
      "plan/briefs/ST-901.yaml",
      "plan/briefs/ST-90.yaml",
      "plan/briefs/ST-9000.yaml",
      "plan/briefs/st-900.yaml",
      "plan/briefs/ST-900.yaml.bak",
      "docs/handoffs/ST-900.txt",
      "docs/handoffs/sub/ST-900.md",
      "plan/briefs/ST-900.yaml/x",
      "plan/briefs/XST-900.yaml",
      "docs/handoffs/ST-900xmd",
      "x/plan/briefs/ST-900.yaml",
    ])("names %s: only plan/briefs/<unit>.yaml of its own unit is taken", (path) => {
      expect(judge(kind, [[path, "A"]])).toEqual([`${rule} ${path}`]);
    });
    it("names the brief of an unknown unit: a record with no unit takes no brief", () => {
      for (const path of [BRIEF, "plan/briefs/ST-901.yaml", "plan/briefs/undefined.yaml"]) {
        expect(judge(kind, [[path, "A"]], { unit: undefined })).toEqual([`${rule} ${path}`]);
      }
    });
    it("takes the YAML brief and the plan of its own unit, added or edited", () => {
      for (const path of [`plan/briefs/${UNIT}.yaml`, `plan/plans/${UNIT}.yaml`]) {
        expect([judge(kind, [[path, "A"]]), judge(kind, [[path, "M"]])]).toEqual([[], []]);
        expect(judge(kind, [[path, "D"]])).toEqual([`${rule} ${path}`]);
        for (const status of ["A", "M"] as const) expect(judge(kind, [[path, status]], { unit: "ST-901" })).toEqual([`${rule} ${path}`]);
      }
    });
    it("takes a new known gap without a unit: only the brief needs the unit", () => {
      expect(judge(kind, [[GAP, "A"]], { unit: undefined })).toEqual([]);
    });
    it("takes each of the two by its own status: the brief added and the gap changed, and the other way round", () => {
      expect(judge(kind, [[BRIEF, "A"], [GAP, "M"]])).toEqual([`stopper-path ${GAP}`]);
      expect(judge(kind, [[BRIEF, "M"], [GAP, "A"]])).toEqual([]);
    });
    it.each(["D", "T"] as const)("names its own brief when its status is %s", (status) => {
      expect(judge(kind, [[BRIEF, status]])).toEqual([`${rule} ${BRIEF}`]);
    });
    it.each(["M", "D", "T"] as const)("names a known gap when its status is %s", (status) => {
      expect(judge(kind, [[GAP, status]])).toEqual([`stopper-path ${GAP}`]);
    });
    it.each([
      ["docs/known-gaps/sub/gap.md", rule],
      ["docs/known-gaps/gap.txt", rule],
      ["docs/known-gaps/gap.md.bak", rule],
      ["docs/known-gaps.md", "stopper-path"],
      ["docs/known-gapsx/gap.md", rule],
      ["x/docs/known-gaps/gap.md", rule],
      ["docs/known-gaps/gapxmd", rule],
    ])("names %s as it did before", (path, expected) => {
      expect(judge(kind, [[path, "A"]])).toEqual([`${expected} ${path}`]);
    });
    it("names the two paths when the PR has no file changes (no brief): they are not taken without a status", () => {
      expect(brief(scope(input({ kind, place: "base", unit: UNIT, paths: [BRIEF, GAP] })))).toEqual([`${rule} ${BRIEF}`, `stopper-path ${GAP}`]);
    });
    it("names the two paths when the list of statuses does not hold them", () => {
      expect(brief(scope(input({ kind, place: "base", unit: UNIT, paths: [BRIEF, GAP], briefScope: changes("compiler/base/SPEC.md") })))).toEqual([
        `${rule} ${BRIEF}`,
        `stopper-path ${GAP}`,
      ]);
    });
    it.each(["package.json", "package-lock.json"])("names the root file %s as it did before", (path) => {
      expect(judge(kind, [[path, "M"]])).toEqual([`stopper-path ${path}`]);
    });
    it("judges no record file, of its own unit or of another (a record is judged by gate review-record)", () => {
      expect(judge(kind, [`records/${UNIT}.json`, "records/ST-901.json"])).toEqual([]);
    });
  });

  it.each([
    ["stopper", { kind: "stopper", place: "tools/gate" }, []],
    ["gate-hotfix", { kind: "gate-hotfix" }, ["not-gate-path docs/known-gaps/some-gap.md"]],
    ["wiring", { kind: "wiring" }, ["wiring-path docs/known-gaps/some-gap.md"]],
    ["frozen-security-fix", { kind: "frozen-security-fix" }, ["fix-scope docs/known-gaps/some-gap.md", "security-fix-test (pr)"]],
    ["carry", { kind: "carry" }, []],
    ["sample", { kind: "sample", place: "labs" }, ["stopper-path docs/known-gaps/some-gap.md"]],
    ["docs", { kind: "docs" }, ["kind-not-built (pr)"]],
    ["legacy-removal", { kind: "legacy-removal" }, ["kind-not-built (pr)"]],
  ] as const)("a %s PR gets the answer it had before", (_name, given, expected) => {
    expect(
      brief(scope(input({ ...given, unit: UNIT, reviewerLines: 2, paths: [BRIEF, GAP], briefScope: changes([BRIEF, "A"], [GAP, "A"]) }))),
    ).toEqual(expected);
  });
});
