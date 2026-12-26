import { describe, expect, it } from "vitest";
import { NPM_FILES, freeze } from "../freeze.ts";
import { KINDS } from "../input.ts";
import { main } from "../main.ts";
import { architecture, baseFiles, brief, fake, input } from "./support.ts";

describe("gate freeze (brief S0-2a, 4.2)", () => {
  it("is silent on paths of the allowlist and of the allowed root files", () => {
    const paths = ["compiler/base/src/a.ts", "tools/gate/src/main.ts", "docs/rules/x.md", ".github/workflows/ci.yml", "architecture.json", "package.json"];
    expect(freeze(input({ kind: "stopper", paths }), architecture)).toEqual([]);
  });

  it("is silent on the record files, the gates that v3 maintains and AGENTS.md (brief S0-2b4a, 4.1)", () => {
    const paths = ["records/S0-2b4a.json", "tests/pr-gate/wiring.test.mjs", "tests/slot-ledger/a.mjs", "tests/review-record/a", "tests/basis-record/a", "tests/strip-signature/a", "tests/push-gate/a", ".githooks/pre-push", "scripts/strip-pr-signature.sh", "scripts/scan-pr-text.sh", "scripts/check-workflows.mjs", "scripts/required-contexts.tsv", "scripts/privileged-workflows.tsv", "docs/known-gaps.md", "AGENTS.md"];
    expect(freeze(input({ kind: "stopper", paths }), architecture)).toEqual([]);
  });

  it("is silent on a file of docs/intake and red on its neighbours (ST-85)", () => {
    expect(freeze(input({ kind: "stopper", paths: ["docs/intake/README.md", "docs/intake/2026-12-18-a.md"] }), architecture)).toEqual([]);
    const paths = ["docs/intakex/a.md", "docs/intake"];
    expect(brief(freeze(input({ kind: "stopper", paths }), architecture))).toEqual(paths.map((p) => `frozen-path ${p}`));
  });

  it("is silent on one file of docs/known-gaps and red on what is not a file directly in it (ST-77)", () => {
    expect(freeze(input({ kind: "stopper", paths: ["docs/known-gaps.md", "docs/known-gaps/a-gap.md"] }), architecture)).toEqual([]);
    const paths = ["docs/known-gaps/a/b.md", "docs/known-gaps/a.txt", "docs/known-gaps"];
    expect(brief(freeze(input({ kind: "stopper", paths }), architecture))).toEqual(paths.map((p) => `frozen-path ${p}`));
  });

  it("is silent on the document tests of the rule documents and on CLAUDE.md (brief ST-36, 4.3)", () => {
    const paths = ["tests/playbook-ledger/a", "tests/rule-hierarchy/a", "CLAUDE.md"];
    expect(freeze(input({ kind: "stopper", paths }), architecture)).toEqual([]);
  });

  it("is silent on a skill and red on the rest of .claude/ and on the bare skills folder (brief ST-75)", () => {
    expect(freeze(input({ kind: "stopper", paths: [".claude/skills/add-screen/SKILL.md", ".claude/skills/new-skill/references/a.md"] }), architecture)).toEqual([]);
    const paths = [".claude/settings.json", ".claude/hooks/pre.sh", ".claude/commands/a.md", ".claude/agents/a.md", ".claude/skillsx/a.md", ".claude/skills"];
    expect(brief(freeze(input({ kind: "stopper", paths }), architecture))).toEqual(paths.map((p) => `frozen-path ${p}`));
  });

  it("is still red on the rest of scripts/, of tests/ and of docs/ (brief S0-2b4a, 4.1)", () => {
    const paths = ["scripts/push-gate.sh", "tests/bin/x", "docs/other.md"];
    expect(brief(freeze(input({ kind: "stopper", paths }), architecture))).toEqual(paths.map((p) => `frozen-path ${p}`));
  });

  it("is red on a path under a frozen tree and on an unlisted path, and names each", () => {
    const paths = ["framework/runtime/src/a.ts", "legacy/spec-tools/lib/b.ts", "README.md", "tools/gate/src/main.ts"];
    expect(brief(freeze(input({ kind: "module", paths }), architecture))).toEqual([
      "frozen-path framework/runtime/src/a.ts",
      "frozen-path legacy/spec-tools/lib/b.ts",
      "frozen-path README.md",
    ]);
  });

  it("is red when a feature line is added under framework/ (the fixture of the stopper table)", () => {
    expect(brief(freeze(input({ kind: "module", paths: ["framework/runtime/src/feature.ts"] }), architecture))).toEqual([
      "frozen-path framework/runtime/src/feature.ts",
    ]);
  });

  describe("the files that npm reads by itself (ST-219)", () => {
    const names = [".npmrc", "npmrc", "npm-shrinkwrap.json", "yarn.lock", "binding.gyp", ".npmignore"];
    const trees = architecture.gate.freeze.allow.filter((glob) => glob.endsWith("/**")).map((glob) => glob.slice(0, -2));
    /** The root, two frozen places, and every tree of the allowlist: directly in it, and in a folder below it. */
    const placesOf = (name: string): string[] => [name, `docs/${name}`, `legacy/spec-tools/${name}`, ...trees.flatMap((tree) => [`${tree}${name}`, `${tree}a/__tests__/${name}`])];

    it("holds exactly these names", () => {
      expect([...NPM_FILES]).toEqual(names);
      expect(Object.isFrozen(NPM_FILES)).toBe(true);
    });

    it.each([...names, "node_modules", "node_modules/.bin/a", "node_modules/a/index.js"])("is red on %s at the root, in a frozen tree and in every tree of the allowlist, for every kind", (name) => {
      const paths = placesOf(name);
      expect(trees.length).toBeGreaterThan(20);
      for (const kind of KINDS) {
        const found = freeze(input({ kind, paths, reviewerLines: 2 }), architecture);
        expect(brief(found.filter((f) => f.rule === "npm-file")), kind).toEqual(paths.map((p) => `npm-file ${p}`));
      }
    });

    it("names a path once, and keeps the other findings of the same diff", () => {
      expect(brief(freeze(input({ kind: "stopper", paths: ["README.md", "legacy/.npmrc", "compiler/base/binding.gyp", "tools/gate/src/a.ts"] }), architecture))).toEqual(["npm-file legacy/.npmrc", "npm-file compiler/base/binding.gyp", "frozen-path README.md"]);
      expect(brief(freeze(input({ kind: "frozen-security-fix", paths: ["legacy/.npmrc"], reviewerLines: 1 }), architecture))).toEqual(["npm-file legacy/.npmrc", "reviewers (pr)", "security-fix-test (pr)"]);
    });

    it.each([...names, "node_modules/a.js"])("reads %s in other letter cases and in compatible characters as the same name", (name) => {
      const spelled = [name.toUpperCase(), name.replace("n", "\uFF4E"), name.replace("r", "\uFF52"), name.replace("s", "\u017F")];
      const paths = [...new Set(spelled)].filter((n) => n !== name).map((n) => `docs/rules/${n}`);
      expect(paths.length).toBeGreaterThan(1);
      expect(brief(freeze(input({ kind: "stopper", paths }), architecture))).toEqual(paths.map((p) => `npm-file ${p}`));
    });

    it("is silent on names that only look alike, on folders of that name and on the files that npm is meant to read", () => {
      const paths = ["docs/rules/a.npmrc", "docs/rules/.npmrc.md", "docs/rules/npmrc.ts", "docs/rules/npm-shrinkwrap.json.ts", "docs/rules/binding.gyp.md", "docs/rules/yarn.lock.ts", "docs/rules/a.npmignore", "docs/rules/.npmrc/a.ts", "docs/rules/node_modulesx/a.ts", "docs/rules/a_node_modules/a.ts", "docs/rules/node_modules.ts", "tools/package.json", "tools/package-lock.json", "package.json", "package-lock.json"];
      expect(freeze(input({ kind: "stopper", paths }), architecture)).toEqual([]);
    });

    it("is red through the command line", () => {
      const f = fake({ ...baseFiles(), "in.json": JSON.stringify({ kind: "stopper", paths: ["docs/rules/.npmrc"], bookSections: [], changedLines: 1, reviewerLines: 0 }) });
      expect(main(["freeze", "in.json"], f.io)).toBe(1);
      expect(f.out).toEqual(["npm-file docs/rules/.npmrc: docs/rules/.npmrc is a file that npm reads by itself; no PR may change one", "gate freeze: 1 finding(s)"]);
    });
  });

  describe("kind frozen-security-fix", () => {
    const fix = ["legacy/spec-tools/lib/a.ts", "legacy/spec-tools/lib/__tests__/a.test.ts"];

    it("is silent with two reviewer lines and a test path in the same diff", () => {
      expect(freeze(input({ kind: "frozen-security-fix", paths: fix, reviewerLines: 2 }), architecture)).toEqual([]);
    });

    it("is red with one reviewer line", () => {
      expect(brief(freeze(input({ kind: "frozen-security-fix", paths: fix, reviewerLines: 1 }), architecture))).toEqual([
        "reviewers (pr)",
      ]);
    });

    it("is red without a test path", () => {
      expect(brief(freeze(input({ kind: "frozen-security-fix", paths: [fix[0] ?? ""], reviewerLines: 2 }), architecture))).toEqual([
        "security-fix-test (pr)",
      ]);
    });

    it("reports both when both are missing, reviewers first", () => {
      expect(brief(freeze(input({ kind: "frozen-security-fix", paths: [fix[0] ?? ""], reviewerLines: 0 }), architecture))).toEqual([
        "reviewers (pr)",
        "security-fix-test (pr)",
      ]);
    });
  });
});

describe("gate freeze through the command line: the place is checked as in gate pr-scope (brief ST-29, 4.3 c)", () => {
  const run = (value: unknown): { exit: number; out: string[] } => {
    const f = fake({ ...baseFiles(), "in.json": JSON.stringify(value) });
    return { exit: main(["freeze", "in.json"], f.io), out: f.out };
  };
  const rest = { paths: ["README.md"], bookSections: [], changedLines: 5, reviewerLines: 0 };

  it("stops on a module PR whose place is not in the table", () => {
    expect(run({ ...rest, kind: "module", place: "nowhere" })).toEqual({ exit: 2, out: ["gate: could not run (place nowhere is not in the table)"] });
  });

  it("stops on a contract PR with no place", () => {
    expect(run({ ...rest, kind: "contract" })).toEqual({ exit: 2, out: ["gate: could not run (place is missing)"] });
  });

  it("runs on a stopper PR with no place and answers by the allowlist", () => {
    expect(run({ ...rest, kind: "stopper" }).exit).toBe(1);
    expect(run({ ...rest, kind: "stopper", paths: ["tools/gate/src/main.ts"] })).toEqual({ exit: 0, out: ["gate freeze: green"] });
  });
});
