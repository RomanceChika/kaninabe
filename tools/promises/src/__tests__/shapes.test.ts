import { describe, expect, it } from "vitest";
import { expectGreen, expectRed, num, promises, spec, tests } from "./support.ts";

/** A `SPEC.md` of one module whose line 3 is `line`, with no test file: a promise would be red, a line that is not a promise is green. */
const withLine = (line: string) => promises({ "base/SPEC.md": spec("# base", "", line) }, ["base"]);

/** [the line, the word that a finding names]. A line that looks like a promise and is not in the exact form `- <K5>: ` is red. */
const RED: readonly (readonly [string, string])[] = [
  ["* DG-001: x", "DG-001"],
  ["+ DG-001: x", "DG-001"],
  ["1. DG-001: x", "DG-001"],
  ["1) DG-001: x", "DG-001"],
  ["  - DG-001: x", "DG-001"],
  ["-  DG-001: x", "DG-001"],
  ["\t- DG-001: x", "DG-001"],
  ["\ufeff- DG-001: x", "DG-001"],
  ["- **DG-001**: x", "DG-001"],
  ["- *DG-001*: x", "DG-001"],
  ["- __DG-001__: x", "DG-001"],
  ["- `DG-001`: x", "DG-001"],
  ["- **DG-001:** x", "DG-001"],
  ["- **DG-001：** x", "DG-001"],
  ["- **`DG-001`**: x", "DG-001"],
  ["- DG-001:x", "DG-001"],
  ["- DG-001：x", "DG-001"],
  ["- DG-001:", "DG-001"],
  ["- DG-001 ", "DG-001"],
  ["- DG-001 — x", "DG-001"],
  ["- DG-001 – x", "DG-001"],
  ["- DG-001 - x", "DG-001"],
  ["- DG-001 : x", "DG-001"],
  ["- DG-001. x", "DG-001"],
  ["- DG-001) x", "DG-001"],
  ["- DG-01: x", "DG-01"],
  ["- dg-001: x", "dg-001"],
  ["- DG-001a: x", "DG-001a"],
  ["- V8: x", "V8"],
  ["- UTF-8 — x", "UTF-8"],
  ["- SHA-256 - x", "SHA-256"],
  ["- `UTF-8`: x", "UTF-8"],
  ["- UTF-8", "UTF-8"],
  ["- ADR-0001 — x", "ADR-0001"],
  ["- x86_64 — x", "x86_64"],
  ["- node-24:alpine を使う", "node-24"],
  ["-\tDG-001: x", "DG-001"],
  ["- DG-001\t— x", "DG-001"],
  ["- DG-001\r", "DG-001"],
  ["- DG-001.", "DG-001"],
  ["10. DG-001: x", "DG-001"],
  ["- _DG-001_: x", "DG-001"],
  ["- **`DG-001`:** x", "DG-001"],
  ["- DG-001a — x", "DG-001a"],
  ["- DG-001.\r", "DG-001"],
  ["- DG-001.\tx", "DG-001"],
  ["- DG-001\t", "DG-001"],
];

/** Lines that are not promise-like (or are not promised): green. */
const GREEN: readonly string[] = [
  "- ES2022 supports x",
  "- HTTP2 は…",
  "- arc42 — link",
  "- `v3:lint` を…",
  "- utf8.ts reads x",
  "- see DG-001: x",
  "- A note: x",
  "A DG-001: x in the middle",
  "DG-001: x",
  "- DG-001 x: y",
  "- [ ] DG-001: x",
  "- [DG-001]: x",
  "> - DG-001: x",
  "### DG-001: x",
  "- DG-001, DG-002: x",
  "- DG-001、x",
  "- DG-001 (x)",
  "* DG001: x",
  "  - DG001: x",
  "- **DG001**: x",
  "- **DG-001: x**",
  "- **DG-001 — 題** 本文",
  "- **DG-001.** x",
  "- DG-001 ： x",
  "- DG-001—x",
  "- DG-001; x",
  "- ~~DG-001~~: x",
  "- UTF-8 is x",
  "- DG-001 returns x",
  "- utf-8.ts reads x",
  "- DG-001.5 x",
  "- DG-001)x",
  "- **`DG-001**`: x",
  "- **DG-001** returns x",
  "-DG-001: x",
  "- - DG-001: x",
  "- 1. DG-001: x",
  "- `node-24` を使う",
  "- DG-001.\u3000本文",
  "- DG-001\u3000",
  "- DG-001)\u00a0x",
  "- DG-001.\rx",
  "- `node-24:alpine` を使う",
];

describe("a line that looks like a promise and cannot be read in the exact form", () => {
  it.each(RED)("is red for %j, and the finding names the file, the line and the word", (line, word) => {
    expectRed(withLine(line), 1, "base/SPEC.md", num(3), word);
  });

  it.each(GREEN)("is green for %j (not promise-like, or not promised)", (line) => {
    expectGreen(withLine(line));
  });

  it("reads the exact form as a promise, and a promise with a test and a control is green (control: the same promise without them is red)", () => {
    expectGreen(promises({ "base/SPEC.md": spec("- DG-001: x"), "base/src/a.test.ts": tests("DG-001 x", "DG-001 control x") }, ["base"]));
    expectRed(promises({ "base/SPEC.md": spec("- DG-001: x"), "base/src/a.test.ts": tests("DG-001 x") }, ["base"]), 1, "DG-001");
  });

  it("is red for a line in a code fence, like any other line", () => {
    expectRed(promises({ "base/SPEC.md": spec("# base", "```", "- DG-001 — x", "```") }, ["base"]), 1, "base/SPEC.md", num(3), "DG-001");
  });

  it("gives one finding for each such line, in the order of the lines", () => {
    const result = promises({ "base/SPEC.md": spec("* DG-001: x", "text", "- **DG-002**: y", "- DG-003:") }, ["base"]);
    expectRed(result, 3);
    expect(result.findings.map((line) => /DG-00\d/.exec(line)?.[0])).toEqual(["DG-001", "DG-002", "DG-003"]);
  });

  it("does not turn a line of a file that is not the SPEC.md of a module red", () => {
    expectGreen(promises({ "base/SPEC.md": spec("# base"), "base/NOTES.md": spec("* DG-001: x"), "other/SPEC.md": spec("* DG-001: x") }, ["base"]));
  });

  it("is green for a SPEC.md with no list item (the shape of the real tree)", () => {
    expectGreen(withLine("A line of text."));
  });
});
