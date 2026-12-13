import { expect, it } from "vitest";
import { briefScope } from "../brief-scope.ts";
import { brief, input } from "./support.ts";

const header = "| path | change | why named |";

it("brief-scope reads a correct table in the same frame, so the cases below fail for the table alone (ST-54)", () => {
  const text = ["## 4. Scope", "- may change: none", "- must not change: none", "- named:", "", header + "\n|---|---|---|"].join("\n");
  const scope = input({ kind: "stopper", unit: "ST-99", paths: ["outside.ts"], briefScope: { text, changes: [{ path: "outside.ts", status: "A" as const }] } });
  expect(brief(briefScope(scope))).toEqual(["brief-outside outside.ts"]);
});

it.each([
  ["missing header", "|---|---|---|"],
  ["missing separator", header],
  ["short separator", header + "\n|---|---|"],
  ["invalid separator cell", header + "\n|---|abc|---|"],
])("brief-scope reports only an unreadable brief for a %s (ST-54)", (_name, table) => {
  const text = ["## 4. Scope", "- may change: none", "- must not change: none", "- named:", "", table].join("\n");
  const changes = [{ path: "outside.ts", status: "A" as const }];
  const scope = input({ kind: "stopper", unit: "ST-99", paths: ["outside.ts"], briefScope: { text, changes } });
  expect(brief(briefScope(scope))).toEqual(["brief-unreadable docs/handoffs/ST-99.md"]);
});
