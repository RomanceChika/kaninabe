import { expect, it } from "vitest";
import { baseFiles, fake } from "../../__tests__/support.ts";
import { main } from "../../main.ts";
import { BRIEF } from "./support.ts";

const own = "plan/briefs/C-16c.yaml";
const run = (files: Record<string, string>): { code: number; out: string[] } => {
  const f = fake({ ...baseFiles(), "plan/pbis.yaml": "pbis:\n  - issue: 398\n    title: 骨格\n", "arch/v3/interfaces.md": "## 7. View\n", ...files });
  return { code: main(["unit", "C-16c"], f.io), out: f.out };
};

it("prints the digest of a brief that is of the form, before there is a plan", () => {
  expect(run({ [own]: BRIEF })).toEqual({ code: 0, out: [expect.stringMatching(/^plan\/briefs\/C-16c\.yaml sha256 [0-9a-f]{64}$/), "gate unit: green"] });
});

it("names what is wrong, and a brief that is not there", () => {
  expect(run({ [own]: `${BRIEF}facts: []\n` })).toMatchObject({ code: 1, out: [expect.anything(), expect.stringMatching(/^unit-form /), "gate unit: 1 finding(s)"] });
  expect(run({})).toMatchObject({ code: 1, out: [expect.stringContaining("there is no brief"), "gate unit: 1 finding(s)"] });
});
