import { describe, expect, it } from "vitest";
import { freeze } from "../freeze.ts";
import { main } from "../main.ts";
import { architecture, baseFiles, brief, fake, input } from "./support.ts";

describe("gate freeze (brief S0-2a, 4.2)", () => {
  it("is silent on paths of the allowlist and of the allowed root files", () => {
    const paths = ["compiler/base/src/a.ts", "tools/gate/src/main.ts", "docs/rules/x.md", ".github/workflows/ci.yml", "architecture.json", "package.json"];
    expect(freeze(input({ kind: "stopper", paths }), architecture)).toEqual([]);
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
