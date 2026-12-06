import { describe, expect, it } from "vitest";
import { checkRows } from "../../../checks.table.ts";
import { check } from "../check.ts";
import { greenSnapshot, withFile, withoutFile } from "./fixtures.ts";
import { plants } from "./plants.ts";

describe("arch check on a correct tree", () => {
  it("has no finding", () => {
    expect(check(greenSnapshot())).toEqual([]);
  });

  it("is deterministic: the same snapshot gives the same findings", () => {
    const s = withFile(greenSnapshot(), "compiler/base/src/findings/leak.ts", 'import "@kaninabe/spec";\n');
    expect(check(s)).toEqual(check(s));
  });
});

describe.each(checkRows)("check $id", (row) => {
  const red = plants[row.red];
  const silent = plants[row.silent];

  it(`is red on its plant "${row.red}" and names the offending path`, () => {
    if (red === undefined) throw new Error(`no plant ${row.red}`);
    const findings = check(red.apply(greenSnapshot()));
    const mine = findings.filter((f) => f.check === row.id);
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.map((f) => f.path)).toContain(red.offender);
    expect(mine.every((f) => f.message.length > 0)).toBe(true);
  });

  it(`is silent on its twin "${row.silent}"`, () => {
    if (silent === undefined) throw new Error(`no plant ${row.silent}`);
    expect(check(silent.apply(greenSnapshot()))).toEqual([]);
  });
});

describe("arch check, further cases", () => {
  it("is red on a hand-edited architecture.json (generated-drift)", () => {
    const s = greenSnapshot();
    const text = s["architecture.json"];
    if (text === undefined) throw new Error("fixture has no architecture.json");
    const findings = check(withFile(s, "architecture.json", text.replace('"3.0"', '"3.1"')));
    expect(findings.some((f) => f.check === "generated-drift" && f.path === "architecture.json")).toBe(true);
  });

  it("is red when a generated module tsconfig.json is missing", () => {
    expect(check(withoutFile(greenSnapshot(), "compiler/base/tsconfig.json")).some((f) => f.check === "generated-drift" && f.path === "compiler/base/tsconfig.json")).toBe(true);
  });
});
