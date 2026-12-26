import { describe, expect, it } from "vitest";
import type { SchemaObject } from "@kaninabe/base/artifact";

// BK-9, arch/v3/interfaces.md 2: an object of the generated migrations is made once. The type check judges these lines;
// when the type takes one of the refused values again, the answers below do not fit their type, and the type check stops there.
type Answer<Value> = Value extends SchemaObject["reapply"] ? "taken" : "refused";

describe("AR-033 the one way to apply an object", () => {
  it("AR-033 is create, and no value that makes an object again", () => {
    const create: Answer<"create"> = "taken";
    /** An object is not replaced, a taken name is not passed over, and an object is not dropped and made again. */
    const again: [Answer<"replace">, Answer<"guarded_create">, Answer<"reassert">] = ["refused", "refused", "refused"];
    expect([create, ...again]).toEqual(["taken", "refused", "refused", "refused"]);
  });

  it("AR-033 control: every value that the type takes is create, not only the three above", () => {
    const only = (value: SchemaObject["reapply"]): "create" => value;
    expect(only("create")).toBe("create");
  });
});
