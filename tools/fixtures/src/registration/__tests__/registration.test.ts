import { describe, expect, it } from "vitest";
import { bookCompared, bookNames, castFindings, castScan, diagnostics, expected, kinds, run } from "./registration.ts";

const diag = diagnostics();

describe("the registration fixture", () => {
  for (const kind of kinds) {
    describe(kind, () => {
      it("run: the registered row executes and returns the expected output", () => {
        expect(run()[kind]).not.toEqual([]);
        expect(run()[kind]).toEqual(expected[kind]);
      });
      it("type-control: every control line fails with the diagnostic code written beside it", () => {
        const controls = diag[kind].controls;
        expect(controls.length).toBeGreaterThanOrEqual(3);
        for (const c of controls) expect({ kind: c.kind, actual: c.actual }).toEqual({ kind: c.kind, actual: c.written });
      });
      it("twin: every twin of a control compiles", () => {
        for (const c of diag[kind].controls) expect({ kind: c.kind, errors: c.twinErrors }).toEqual({ kind: c.kind, errors: 0 });
        for (const t of diag[kind].twins) expect({ kind: t.kind, errors: t.errors }).toEqual({ kind: t.kind, errors: 0 });
      });
    });
  }
  it("slice: a narrower provider compiles and a wider provider and a missing key do not", () => {
    const slice = diag.slice;
    expect(slice.twins.find((t) => t.kind === "narrow-provider")?.errors).toBe(0);
    expect(slice.controls.map((c) => c.kind)).toEqual(expect.arrayContaining(["wide-provider", "missing-provider", "mismatched-provider"]));
  });
  it("book: the declarations equal the book's, for every compared name", () => {
    const r = bookCompared();
    expect(r.compared).toEqual(bookNames);
    expect(r.mismatched).toEqual([]);
  });
  it("cast: the fixture has no as, no any and no non-null assertion, and the scan sees a planted cast", () => {
    const r = castScan();
    expect(r.scanned).toEqual(expect.arrayContaining(["api.ts", "rows.ts", "registration.ts", "check.type-control.ts", "slice.type-control.ts"]));
    expect(r.findings).toEqual([]);
    expect([...new Set(r.planted.map((f) => f.kind))].sort()).toEqual(["any", "as", "assertion", "non-null"]);
  });
});
