import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

// Brief S0-1a, done-when row 9. Run under `vitest.v3.config.mts`: the name resolves to the file of the
// new tree. The frozen runtime package of the same name exports many things; the shell of the new tree exports nothing.

/** The module of a file of this tree. */
const fileOf = (path: string): Promise<unknown> => import(pathToFileURL(join(import.meta.dirname, "../../..", path)).href);

describe("module names in the development tree", () => {
  it("resolves @kaninabe/runtime to the shell packages/runtime/src/index.ts", async () => {
    const entry = await import("@kaninabe/runtime");
    expect(Object.keys(entry)).toEqual([]);
  });

  // A unit gets exports when it lands, so the test compares the module with the file, whatever the file exports.
  it("resolves a unit entry to the file of its folder (spec/syntax)", async () => {
    const entry = await import("@kaninabe/spec/syntax");
    expect(entry).toBe(await fileOf("compiler/spec/src/syntax/index.ts"));
  });
  it("control: the file of another unit, and of the module root, is another module", async () => {
    const entry = await import("@kaninabe/spec/syntax");
    expect(entry).not.toBe(await fileOf("compiler/spec/src/model/index.ts"));
    expect(entry).not.toBe(await fileOf("compiler/spec/src/index.ts"));
  });
});
