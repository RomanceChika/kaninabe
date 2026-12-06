import { describe, expect, it } from "vitest";

// Brief S0-1a, done-when row 9. Run under `vitest.v3.config.mts`: the name resolves to the empty shell of the
// new tree. The frozen runtime package of the same name exports many things; the shell exports nothing.
describe("module names in the development tree", () => {
  it("resolves @kaninabe/runtime to the shell packages/runtime/src/index.ts", async () => {
    const entry = await import("@kaninabe/runtime");
    expect(Object.keys(entry)).toEqual([]);
  });

  it("resolves a unit entry to the empty file of its folder (spec/syntax)", async () => {
    const entry = await import("@kaninabe/spec/syntax");
    expect(Object.keys(entry)).toEqual([]);
  });
});
