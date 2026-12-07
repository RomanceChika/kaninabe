import { describe, expect, it } from "vitest";
import { scopeInputSchema } from "../input.ts";

const base = { kind: "stopper", paths: ["tools/a.ts"], bookSections: [], changedLines: 3, reviewerLines: 2 };

describe("the scope input schema (brief S0-2a, 4.1)", () => {
  it("fills the defaults: sizeClass normal, nothing released", () => {
    expect(scopeInputSchema.parse(base)).toEqual({ ...base, sizeClass: "normal", released: [] });
  });

  it("keeps the optional place and unit when given", () => {
    const parsed = scopeInputSchema.parse({ ...base, kind: "module", place: "spec/syntax", unit: "A-03a" });
    expect(parsed.place).toBe("spec/syntax");
    expect(parsed.unit).toBe("A-03a");
  });

  it.each([
    ["an unknown key", { ...base, extra: 1 }],
    ["a missing paths field", { kind: "stopper", bookSections: [], changedLines: 3, reviewerLines: 2 }],
    ["a missing changedLines field", { kind: "stopper", paths: [], bookSections: [], reviewerLines: 2 }],
    ["a missing reviewerLines field", { kind: "stopper", paths: [], bookSections: [], changedLines: 2 }],
    ["a kind that is not on the list", { ...base, kind: "feature" }],
    ["a negative line count", { ...base, changedLines: -1 }],
    ["a fractional reviewer count", { ...base, reviewerLines: 1.5 }],
    ["a size class that is not on the list", { ...base, sizeClass: "huge" }],
    ["a book section that is not an integer", { ...base, bookSections: [1.5] }],
    ["an empty path", { ...base, paths: [""] }],
  ])("refuses %s", (_name, value) => {
    expect(scopeInputSchema.safeParse(value).success).toBe(false);
  });

  it.each(["module", "contract", "stopper", "gate-hotfix", "frozen-security-fix", "carry", "sample", "docs", "wiring", "legacy-removal"])(
    "accepts the kind %s",
    (kind) => {
      expect(scopeInputSchema.safeParse({ ...base, kind }).success).toBe(true);
    },
  );
});
