import { describe, expect, it } from "vitest";
import type { SchemaObject } from "@kaninabe/base/artifact";

// BK-9, arch/v3/interfaces.md 2: an object of the generated migrations is made once. The type check judges these lines;
// a value that the type takes again leaves its `@ts-expect-error` unused, and the type check stops there.
describe("AR-033 the one way to apply an object", () => {
  it("AR-033 is create, and no value that makes an object again", () => {
    const create: SchemaObject["reapply"] = "create";
    // @ts-expect-error AR-033: an object is not replaced
    const replace: SchemaObject["reapply"] = "replace";
    // @ts-expect-error AR-033: a taken name is not passed over
    const guarded: SchemaObject["reapply"] = "guarded_create";
    // @ts-expect-error AR-033: an object is not dropped and made again
    const reassert: SchemaObject["reapply"] = "reassert";
    expect(new Set([create, replace, guarded, reassert]).size).toBe(4);
  });

  it("AR-033 control: every value that the type takes is create, not only the three above", () => {
    const only = (value: SchemaObject["reapply"]): "create" => value;
    expect(only("create")).toBe("create");
  });
});
