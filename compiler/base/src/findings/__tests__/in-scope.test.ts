import { inScope, type Scope } from "@kaninabe/base/findings";
import { describe, expect, it } from "vitest";

const listed: Scope = { all: false, subjects: [{ kind: "table", id: "loans" }, { kind: "event", id: "lend" }] };

describe("inScope", () => {
  it("DG-023 is true for any subject when the scope is all", () => {
    expect(inScope({ all: true }, { kind: "table", id: "loans" })).toBe(true);
    expect(inScope({ all: true }, { kind: "file", id: "a.yaml" })).toBe(true);
  });

  it("DG-023 control: an empty list in place of all makes it false", () => {
    expect(inScope({ all: true }, { kind: "table", id: "loans" })).toBe(true);
    expect(inScope({ all: false, subjects: [] }, { kind: "table", id: "loans" })).toBe(false);
  });

  it("DG-024 is true for a subject with the kind and id of a listed one", () => {
    expect(inScope(listed, { kind: "table", id: "loans" })).toBe(true);
    expect(inScope(listed, { kind: "event", id: "lend" })).toBe(true);
  });

  it("DG-024 control: another id, or another kind, makes it false", () => {
    expect(inScope(listed, { kind: "table", id: "loans" })).toBe(true);
    expect(inScope(listed, { kind: "table", id: "books" })).toBe(false);
    expect(inScope(listed, { kind: "screen", id: "loans" })).toBe(false);
    expect(inScope(listed, { kind: "table", id: "lend" })).toBe(false);
  });

  it("DG-024 is false for an id that only starts like a listed one, or differs in case", () => {
    for (const id of ["loans2", "loan", "Loans"]) expect(inScope(listed, { kind: "table", id })).toBe(false);
  });
});
