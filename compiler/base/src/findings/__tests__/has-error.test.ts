import { checkId, findingsFor, hasError } from "@kaninabe/base/findings";
import { describe, expect, it } from "vitest";

const input = { message: "m", at: { file: "a.yaml" }, fix: "f", subject: { kind: "file", id: "a.yaml" } } as const;
const made = () => findingsFor(checkId("V1"));

describe("hasError", () => {
  it("DG-009 is true when one finding among warnings is an error", () => {
    expect(hasError([made().warning(input), made().error(input), made().warning(input)])).toBe(true);
    expect(hasError([made().missing(input)])).toBe(true);
    expect(hasError([made().warning(input)])).toBe(false);
    expect(hasError([])).toBe(false);
  });

  it("DG-009 control: turning the one error into a warning makes it false", () => {
    expect(hasError([made().warning(input), made().error(input)])).toBe(true);
    expect(hasError([made().warning(input), made().warning(input)])).toBe(false);
  });
});
