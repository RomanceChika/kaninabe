import { describe, it } from "vitest";
import { expectGreen, expectNoVerdict, expectRed, noteOf, noteWith, notes, num, run } from "./support.ts";

const note = (path: string) => `line one\nsee ${noteOf(path)} here\n`;
const here = { "legacy/a.ts": "", "legacy/dir/b.ts": "", "legacy/a..b": "" };

describe("a note of the legacy kind", () => {
  it("is green when the path is a file of the tree, in a SPEC.md or in a test", () => {
    expectGreen(notes({ ...here, "m/SPEC.md": note("legacy/a.ts"), "m/a.test.ts": note("legacy/dir/b.ts") }));
  });

  it("is green for a folder of the tree", () => {
    expectGreen(notes({ ...here, "m/SPEC.md": note("legacy/dir") }));
  });

  it("is red when the path is not in the tree, with the file and the line", () => {
    expectRed(notes({ ...here, "m/SPEC.md": note("legacy/none.ts") }), 1, "m/SPEC.md", num(2));
  });

  it("is red in a *.test.ts too", () => {
    expectRed(notes({ ...here, "m/a.test.ts": note("legacy/none.ts") }), 1, "m/a.test.ts", num(2));
  });

  it("is green when there is no note, and does not read a note of another kind of file", () => {
    expectGreen(notes({ ...here, "m/SPEC.md": "nothing\n", "m/README.md": note("legacy/none.ts"), "m/a.ts": note("legacy/none.ts") }));
  });

  it("is red for each note and finds two on different lines", () => {
    const result = notes({ ...here, "m/SPEC.md": `${note("legacy/none.ts")}${note("legacy/gone.ts")}` });
    expectRed(result, 2, "m/SPEC.md", num(2));
    expectRed(result, 2, "m/SPEC.md", num(4));
  });
});

describe("a path that is not allowed, whether or not it is in the tree", () => {
  const always = () => true;
  it.each([
    ["empty", ""],
    ["a trailing slash", "legacy/"],
    ["a backslash", "legacy\\a.ts"],
    ["a . segment", "legacy/./a.ts"],
    ["a leading . segment", "./legacy/a.ts"],
    ["a .. segment", "legacy/../legacy/a.ts"],
    ["a leading ..", "../x"],
    ["a leading slash", "/legacy/a.ts"],
    ["a // segment", "legacy//a.ts"],
    ["the path . alone", "."],
    ["the path .. alone", ".."],
  ])("is red for %s, even when the tree would have the path", (_name, path) => {
    expectRed(notes({ ...here, "m/SPEC.md": note(path) }, always), 1, "m/SPEC.md", num(2));
  });

  it("is legal for a .. that is inside of a name (near-miss of the .. segment, with the path in the tree)", () => {
    expectGreen(notes({ ...here, "m/SPEC.md": note("legacy/a..b") }, always));
    expectGreen(notes({ ...here, "m/SPEC.md": note("legacy/a..b") }));
  });

  it("is red for a name with .. inside that is not in the tree", () => {
    expectRed(notes({ ...here, "m/SPEC.md": note("legacy/c..d") }), 1, "m/SPEC.md", num(2));
  });
});

describe("a note is checked wherever it is written", () => {
  const missing = noteOf("legacy/none.ts");
  const forms = [
    ["a test title string", `it("DG-001 x ${missing}", () => {});`],
    ["a string with single quotes", `it('x ${missing}', () => {});`],
    ["backticks", `see \`${missing}\` here`],
    ["after an odd quote", `a 5" disk ${missing}`],
    ["after an odd backtick", `a \` tick ${missing}`],
  ] as const;

  it.each(forms)("is red in %s when the path is not there", (_name, text) => {
    expectRed(notes({ ...here, "m/SPEC.md": `${text}\n` }), 1, "m/SPEC.md", num(1));
    expectRed(notes({ ...here, "m/a.test.ts": `${text}\n` }), 1, "m/a.test.ts", num(1));
  });

  it.each(forms)("is green in %s when the path is there (control)", (_name, text) => {
    expectGreen(notes({ ...here, "m/SPEC.md": `${text.replace("legacy/none.ts", "legacy/a.ts")}\n` }));
  });
});

describe("a malformed note", () => {
  it.each([
    ["no space after the colon", noteWith("gone]")],
    ["no space and an existing path", noteWith("legacy/a.ts]")],
    ["no closing bracket", `${noteOf("legacy/a.ts").slice(0, -1)} and more`],
    ["nothing after the colon", noteWith("")],
  ])("is red for %s", (_name, text) => {
    expectRed(notes({ ...here, "m/SPEC.md": `x\n${text}\n` }), 1, "m/SPEC.md", num(2));
  });

  it("is green for the well-formed note (control)", () => {
    expectGreen(notes({ ...here, "m/SPEC.md": `x\n${noteOf("legacy/a.ts")}\n` }));
  });
});

describe("the tree that cannot be read", () => {
  it("gives no verdict when the tree is not there", () => {
    expectNoVerdict(run(["notes", "tree"], {}));
  });
});
