import { expect, it } from "vitest";
import { misplaced } from "../places.ts";
import type { Named } from "../places.ts";

const LONG = "name-of-thirty-one-long.test.ts";
const TREE = ["README.md", "tools/gate/src/a.ts", "tools/gate/src/__tests__/a.test.ts", `tools/gate/src/__tests__/${LONG}`, "docs/rules/a.md"];
const wrong = (over: Partial<Named>, after = TREE): string[] => misplaced({ touches: ["tools/gate/", "docs/rules/"], designAt: [], contentAt: [], targets: [], ...over }, TREE, after);

it.each<[string, Partial<Named>]>([
  ["what is there", { touches: ["tools/gate/**", "README.md", "tools/*/src/", "tools/**/s*/"], contentAt: ["tools/gate/src/__tests__/"], targets: ["tools/gate/src/a.ts"], designAt: ["docs/rules/a.md"] }],
  ["a new file in a folder that is there", { touches: ["tools/gate/src/b.ts", "LICENSE"], contentAt: ["tools/gate/src/b.ts"] }],
  ["a new folder, and what is in it", { touches: ["tools/plan/"], contentAt: ["tools/plan/SPEC.md", "tools/plan/src/__tests__/"] }],
  ["a new document that the plan writes", { contentAt: ["docs/rules/b.md"], designAt: ["docs/rules/b.md"] }],
  ["a long name that is there", { contentAt: [`tools/gate/src/__tests__/${LONG}`] }],
])("admits %s", (_name, over) => {
  expect(wrong(over)).toEqual([]);
});

it.each<[string, Partial<Named>, string]>([
  ["a scope in a folder that is not there", { touches: ["tools/none/src/"] }, "tools/none/src/"],
  ["a pattern in a folder that is not there", { touches: ["tools/none/src/**"] }, "tools/none/src/**"],
  ["a sentence after a star", { touches: ["tools/*/fact-one/step-two/b.md"] }, "tools/*/fact-one/step-two/b.md"],
  ["sentences with stars", { touches: ["tools/*/read-first*/then-fix*/b.md"] }, "tools/*/read-first*/then-fix*/b.md"],
  ["sentences as folders", { contentAt: ["docs/rules/step-one-read/step-two-write/b.md"] }, "docs/rules/step-one-read/step-two-write/b.md"],
  ["a sentence as a folder of a new one", { touches: ["tools/plan/"], contentAt: ["tools/plan/read-it-first/b.ts"] }, "tools/plan/read-it-first/b.ts"],
  ["a target in a folder that is not there", { targets: ["tools/none/a.test.ts"] }, "tools/none/a.test.ts"],
  ["a design change in a document that nobody writes", { designAt: ["docs/rules/b.md"] }, "docs/rules/b.md"],
  ["a long new name", { contentAt: [`docs/rules/${LONG}`] }, `docs/rules/${LONG}`],
  ["a long new pattern", { touches: [`tools/gate/*${LONG}`] }, `tools/gate/*${LONG}`],
])("names %s", (_name, over, entry) => {
  expect(wrong(over)).toEqual([entry]);
});

it("does not take a long name, or the folder of a scope, that only the change brings", () => {
  const own = `docs/rules/${LONG}`;
  expect(wrong({ contentAt: [own] }, [...TREE, own])).toEqual([own]);
  expect(wrong({ touches: ["docs/rules/one/two/"] }, [...TREE, "docs/rules/one/two/a.md"])).toEqual(["docs/rules/one/two/"]);
});
