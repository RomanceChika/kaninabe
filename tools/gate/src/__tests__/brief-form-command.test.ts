import { describe, expect, it } from "vitest";
import { briefForm } from "../brief-form.ts";
import { RECORD } from "../collect/__tests__/repo.ts";
import { BRIEF, briefText } from "./judge-repo.ts";
import { input } from "./support.ts";

const findings = (text: string) => {
  const paths = [BRIEF, RECORD];
  const changes = paths.map((path) => ({ path, status: "A" as const }));
  return briefForm(input({ kind: "stopper", unit: "ST-99", paths, briefScope: { text, changes } }));
};

// Derive the new id from a single fault, independently of the case under test.
const checkCommandRule = (found: ReturnType<typeof findings>) => {
  expect(found).toHaveLength(1);
  const reference = findings(briefText().replace("`git status`", "git status"));
  expect(reference).toHaveLength(1);
  const rule = found[0]?.rule;
  expect(rule).toBeTruthy();
  expect(rule).toBe(reference[0]?.rule);
  const existing = ["file", "head", "kind", "cast", "headings", "body", "base", "facts", "conditions"];
  expect(existing.map((id) => "brief-form-" + id)).not.toContain(rule);
};

describe.each([
  [7, "- command:", " `git status`"],
  [8, "1. command:", " `npm test`"],
] as const)("brief-form item %i (ST-56, rule 9)", (_item, prefix, original) => {
  const check = (suffix: string) => findings(briefText().replace(prefix + original, prefix + suffix));

  it.each([
    " `true`",
    " `true` This runs `true` once.",
    " `true` and `false`",
  ])("accepts command:%j", (suffix) => {
    expect(check(suffix)).toEqual([]);
  });

  it.each([
    " true",
    " `true",
    " ``",
    " `true`.",
    " `true`\tnote",
    "  `true`",
    "`true`",
    "\t`true`",
    " `echo\n   hello`",
  ])("reports one finding for command:%j", (suffix) => {
    checkCommandRule(check(suffix));
  });
});

const secondFact = "- command: true\n  expected: exit 0\n  measured: exit 0\n";
const secondCondition = "2. command: ``\n   expected: exit 0\n   fails when: red\n   when: planning\n";

it.each([
  ["a second fact", secondFact, ""],
  ["a second condition", "", secondCondition],
  ["violations in both items", secondFact, secondCondition],
])("reports rule 9 once for %s", (_name, fact, condition) => {
  const text = briefText()
    .replace("## 8. Done when", fact + "## 8. Done when")
    .replace("## 9. Review points", condition + "## 9. Review points");
  checkCommandRule(findings(text));
});
