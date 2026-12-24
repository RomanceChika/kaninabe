import { describe, expect, it } from "vitest";
import { freeze } from "../../../gate/src/freeze.ts";
import type { ScopeInput } from "../../../gate/src/input.ts";
import { classify, pathTableOf, unitOf } from "../path-class.ts";
import { architectureSchema } from "../schemas.ts";
import type { PathClassName } from "../path-class.ts";
import { readRootJson as read } from "./read-root.ts";
const architecture = architectureSchema.parse({ tree: read("arch/v3/module-tree.json"), gate: read("arch/v3/gate-data.json") });
const table = pathTableOf(architecture);

type Case = readonly [path: string, cls: PathClassName, module?: string, unit?: string];

// One path per class and per module layer, written by hand. A module that has no units and a module that has
// units are both covered; so are the nested pair `conformance` and `conformance/reference`.
const cases: readonly Case[] = [
  // src / test / spec / generated in every layer of the table
  ["packages/contract/src/index.ts", "src", "contract"],
  ["packages/contract/src/__tests__/index.test.ts", "test", "contract"],
  ["packages/contract/SPEC.md", "spec", "contract"],
  ["packages/contract/tsconfig.json", "generated", "contract"],
  ["compiler/solver/src/index.ts", "src", "solver"],
  ["compiler/solver/src/__tests__/solve.test.ts", "test", "solver"],
  ["compiler/solver/SPEC.md", "spec", "solver"],
  ["compiler/lower/src/index.ts", "src", "lower"],
  ["compiler/lower/src/locks/index.ts", "src", "lower", "locks"],
  ["compiler/lower/src/locks/__tests__/locks.test.ts", "test", "lower", "locks"],
  ["compiler/base/src/artifact/index.ts", "src", "base", "artifact"],
  ["compiler/base/tsconfig.json", "generated", "base"],
  ["packages/runtime/src/index.ts", "src", "runtime"],
  ["packages/adapters/postgrest/src/index.ts", "src", "adapter-postgrest"],
  ["packages/adapters/postgrest/src/__tests__/a.test.ts", "test", "adapter-postgrest"],
  ["packages/hosts/next/SPEC.md", "spec", "host-next"],
  ["conformance/src/index.ts", "src", "conformance"],
  ["conformance/src/__tests__/run.test.ts", "test", "conformance"],
  ["conformance/SPEC.md", "spec", "conformance"],
  ["conformance/reference/src/index.ts", "src", "reference"],
  ["conformance/reference/src/__tests__/a.test.ts", "test", "reference"],
  ["conformance/reference/SPEC.md", "spec", "reference"],
  ["conformance/reference/tsconfig.json", "generated", "reference"],
  // the package.json of each top directory is generated (R119); only compiler/ and packages/ lie outside every module directory; a deeper one is not that
  ["compiler/package.json", "generated"],
  ["packages/package.json", "generated"],
  ["conformance/package.json", "generated", "conformance"], // inside the directory of module `conformance` (longest dir)
  ["compiler/base/package.json", "src", "base"],
  ["docs/package.json", "frozen"],
  // the rest of the classes, one path each
  ["arch/v3/interfaces.md", "book"],
  ["arch/v3/module-tree.json", "design"],
  ["arch/v3/design-files.sha256", "design"],
  ["docs/handoffs/S0-1a.md", "brief"],
  ["plan/dates.json", "plan"],
  ["docs/rules/process/common/development-flow.md", "rules-doc"],
  ["labs/spike/src/a.ts", "data"],
  ["samples/library/product.md", "data"],
  ["labs/spike/__tests__/a.test.ts", "data"], // data beats test: a `__tests__` folder under labs is data
  ["samples/library/__tests__/a.test.ts", "data"],
  ["tools/arch/src/cli.ts", "stopper"],
  ["tools/arch/src/__tests__/check.test.ts", "stopper"], // stopper beats test under tools/
  ["tools/checks.table.ts", "stopper"],
  [".github/workflows/ci.yml", "stopper"],
  ["architecture.json", "stopper"],
  [".gitignore", "stopper"], // root files of freeze.allowRootFiles
  ["vitest.v3.aliases.json", "stopper"],
  ["package.json", "stopper"],
  ["package-lock.json", "stopper"],
  ["tsconfig.json", "stopper"],
  ["tsconfig.base.json", "stopper"],
  ["vitest.v3.config.mts", "stopper"],
  ["tools/tsconfig.json", "stopper"],
  // the files of today's gates that are on the allowlist of gate-data.json are stopper; nothing else under tests/ is, except the document tests of the rule documents
  ["basis-paths.tsv", "stopper"],
  ["tests/basis-paths/classify-paths.test.mjs", "stopper"],
  ["tests/basis-paths/x", "stopper"],
  ["tests/other/x.mjs", "frozen"],
  ["tests/basis-pathsx/x", "frozen"], // whole path segments
  // the review records are decided by place, before the stopper rule, and have no module (brief S0-2b4a, 4.1)
  ["records/S0-2b4a.json", "record"],
  ["records/a/b.json", "record"],
  ["recordsx/a.json", "frozen"],
  ["docs/records/a.json", "frozen"],
  // the tests, the hooks, the scripts and the documents of the gates that v3 maintains are stopper; the rest of them is frozen
  ["tests/pr-gate/wiring.test.mjs", "stopper"],
  ["tests/slot-ledger/slot-ledger.test.mjs", "stopper"],
  ["tests/review-record/x", "stopper"],
  ["tests/basis-record/x", "stopper"],
  ["tests/strip-signature/x", "stopper"],
  ["tests/push-gate/x", "stopper"],
  [".githooks/pre-push", "stopper"],
  ["scripts/strip-pr-signature.sh", "stopper"],
  ["scripts/scan-pr-text.sh", "stopper"],
  ["scripts/check-workflows.mjs", "stopper"],
  ["scripts/required-contexts.tsv", "stopper"],
  ["scripts/privileged-workflows.tsv", "stopper"],
  ["docs/known-gaps.md", "stopper"],
  ["docs/known-gaps/a-gap.md", "stopper"], // one file per new known gap (ST-77)
  ["docs/known-gaps/a/b.md", "frozen"],
  ["docs/known-gaps/a.txt", "frozen"],
  ["docs/known-gaps", "frozen"],
  ["templates/workflows/ci.product.yml", "stopper"], // the product CI template, the one file of templates/ that is allowed (ST-127)
  ["templates/workflows/pr-gate.product.yml", "frozen"],
  ["templates/workflows/ci.product.yml.bak", "frozen"],
  ["templates/workflows/sub/ci.product.yml", "frozen"],
  ["templates/ci.product.yml", "frozen"],
  ["templates", "frozen"],
  ["docs/intake/README.md", "stopper"], // the raw sources of rules (ST-85)
  ["docs/intake/2026-12-18-principles-draft-15.md", "stopper"],
  ["AGENTS.md", "stopper"],
  ["CLAUDE.md", "stopper"], // the tool's pointer file, a root file of freeze.allowRootFiles
  ["tests/playbook-ledger/playbook-ledger.test.mjs", "stopper"], // the document tests of the rule documents
  ["tests/rule-hierarchy/rule-hierarchy.test.mjs", "stopper"],
  // the skills may be reduced to pointers to the playbooks (ST-75); the rest of .claude/ and the bare skills folder stay frozen
  [".claude/skills/add-screen/SKILL.md", "stopper"],
  [".claude/skills/new-skill/references/a.md", "stopper"],
  [".claude/skills", "frozen"],
  [".claude/skillsx/a.md", "frozen"],
  [".claude/settings.json", "frozen"],
  [".claude/hooks/pre.sh", "frozen"],
  [".claude/commands/a.md", "frozen"],
  [".claude/agents/a.md", "frozen"],
  ["scripts/check-review-record.sh", "frozen"],
  ["scripts/push-gate.sh", "frozen"],
  ["tests/bin/x", "frozen"],
  ["tests/playbook-ledgerx/x", "frozen"],
  ["tests/rule-hierarchy.mjs", "frozen"],
  ["CLAUDE.md.bak", "frozen"],
  ["docs/CLAUDE.md", "frozen"],
  ["tests/pr-gatex/x", "frozen"],
  ["docs/known-gaps.md.bak", "frozen"],
  ["docs/intakex/a.md", "frozen"], // a neighbour of docs/intake/ (ST-85)
  ["docs/intake", "frozen"], // the bare folder is not a file of the glob docs/intake/**
  ["docs/known-gapsx.md", "frozen"],
  [".githooksx/pre-push", "frozen"],
  // frozen: everything else
  ["legacy/spec-tools/lib/verify.ts", "frozen"],
  ["framework/runtime/src/index.ts", "frozen"],
  ["README.md", "frozen"],
  ["scripts/classify-paths.sh", "frozen"],
  ["docs/other/notes.md", "frozen"],
];

describe("classify", () => {
  it.each(cases.map(([path, cls, module, unit]) => ({ path, cls, module, unit })))("$path is $cls", ({ path, cls, module, unit }) => {
    const got = classify(path, table);
    expect(got.class).toBe(cls);
    expect(got.module).toBe(module);
    expect(got.unit).toBe(unit);
  });

  it("matches a module directory on whole path segments only", () => {
    expect(classify("packages/adapters/postgrest-x/src/index.ts", table)).toEqual({ class: "frozen" });
    expect(classify("compiler/solver2/src/index.ts", table)).toEqual({ class: "frozen" });
    expect(classify("toolsx/a.ts", table)).toEqual({ class: "frozen" });
  });

  it("takes the module with the longest directory", () => {
    expect(classify("conformance/reference/src/index.ts", table).module).toBe("reference");
    expect(classify("conformance/src/index.ts", table).module).toBe("conformance");
  });

  it("takes the directory of the records itself as a record, with no module and no unit (brief S0-2b4a, 4.1)", () => {
    expect(classify("records", table)).toEqual({ class: "record" });
    expect(classify("records/a/b.json", table)).toEqual({ class: "record" });
    expect(unitOf("records/a/b.json", table)).toBeUndefined();
  });

  it("builds its table from the architecture and holds every module once", () => {
    expect(table.modules.map((m) => m.name)).toEqual(architecture.tree.modules.map((m) => m.name));
    expect(table.allowRootFiles).toEqual(architecture.gate.freeze.allowRootFiles);
  });
});

describe("the two lists together (brief S0-2b4a, 4.1)", () => {
  const maintained = /^(tests\/|\.githooks\/|scripts\/|docs\/|AGENTS\.md$|CLAUDE\.md$|\.claude\/skills\/)/;
  const covered = cases.filter(([path, cls]) => cls === "record" || (cls === "stopper" && maintained.test(path))).map(([path]) => path);
  const stopper: ScopeInput = { kind: "stopper", paths: covered, bookSections: [], changedLines: 0, reviewerLines: 2, sizeClass: "normal", released: [] };

  it("names a path of each new entry of the allow list and of the root files", () => {
    expect(covered).toEqual(expect.arrayContaining(["records/S0-2b4a.json", ".githooks/pre-push", "scripts/check-workflows.mjs", "docs/known-gaps.md", "AGENTS.md", "CLAUDE.md", "tests/playbook-ledger/playbook-ledger.test.mjs", "tests/rule-hierarchy/rule-hierarchy.test.mjs", ".claude/skills/add-screen/SKILL.md"]));
  });

  it("earns no frozen-path from gate freeze with the real architecture for any path that is a record or a maintained stopper", () => {
    expect(freeze(stopper, architecture)).toEqual([]);
  });
});

describe("unitOf", () => {
  it("names the unit of a path under a unit folder, and nothing for a path outside every module", () => {
    expect(unitOf("compiler/lower/src/locks/a.ts", table)).toBe("locks");
    expect(unitOf("compiler/lower/src/a.ts", table)).toBeUndefined();
    expect(unitOf("legacy/a.ts", table)).toBeUndefined();
  });
});
