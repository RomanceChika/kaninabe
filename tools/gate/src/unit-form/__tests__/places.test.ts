import { expect, it } from "vitest";
import { misplaced } from "../places.ts";
import type { Named } from "../places.ts";

const LONG = "name-of-thirty-one-long.test.ts";
const TREE = ["README.md", "tools/gate/src/a.ts", "tools/gate/src/__tests__/a.test.ts", `tools/gate/src/__tests__/${LONG}`, "docs/rules/a.md", "plan/briefs/ST-1.yaml", "docs/handoffs/ST-2.md"];
const wrong = (over: Partial<Named>, after = TREE): string[] => misplaced({ touches: ["tools/gate/", "docs/rules/"], designAt: [], contentAt: [], targets: [], notOurs: [], ...over }, TREE, after);

it.each<[string, Partial<Named>]>([
  ["what is there", { touches: ["tools/gate/**", "README.md", "tools/*/src/", "tools/**/s*/"], contentAt: ["tools/gate/src/__tests__/"], targets: ["tools/gate/src/a.ts"], designAt: ["docs/rules/a.md"], notOurs: ["ST-1", "ST-2"] }],
  ["a new file in a folder that is there", { touches: ["tools/gate/src/b.ts", "LICENSE"], contentAt: ["tools/gate/src/b.ts"] }],
  ["a new folder, and what is in it", { touches: ["tools/plan/"], contentAt: ["tools/plan/SPEC.md", "tools/plan/src/__tests__/"] }],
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
  ["a design change in a new document", { contentAt: ["docs/rules/b.md"], designAt: ["docs/rules/b.md"] }, "docs/rules/b.md"],
  ["a unit without a brief", { notOurs: ["ST-1", "ST-3"] }, "ST-3"],
  ["a new name of more than thirty with a star", { touches: ["tools/gate/read-the-lists-fir*t-then-write"] }, "tools/gate/read-the-lists-fir*t-then-write"],
  ["a long new name", { contentAt: [`docs/rules/${LONG}`] }, `docs/rules/${LONG}`],
])("names %s", (_name, over, entry) => {
  expect(wrong(over)).toEqual([entry]);
});

it("does not take a long name, a document of a design change, or the folder of a scope, that only the change brings", () => {
  const own = `docs/rules/${LONG}`;
  expect(wrong({ contentAt: [own], designAt: ["docs/rules/b.md"] }, [...TREE, own, "docs/rules/b.md"])).toEqual([own, "docs/rules/b.md"]);
  expect(wrong({ touches: ["docs/rules/one/two/"] }, [...TREE, "docs/rules/one/two/a.md"])).toEqual(["docs/rules/one/two/"]);
});
