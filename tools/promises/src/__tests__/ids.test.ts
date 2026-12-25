import { describe, expect, it } from "vitest";
import { expectGreen, expectNoVerdict, expectRed, inTree, modulesOf, promises, run, spec, tests } from "./support.ts";

const one = (specText: string, testText: string, dirs = ["base"]) => promises({ "base/SPEC.md": specText, "base/src/a.test.ts": testText }, dirs);

describe("a promise, its test and its control", () => {
  it("is green when the promise has a test and a control", () => {
    expectGreen(one(spec("- DG-001: x"), tests("DG-001 does x", "DG-001 control does not x")));
  });

  it("does not take a control for the test: a control alone is red, and a test alone is red (control: both is green)", () => {
    expectRed(one(spec("- DG-001: x"), tests("DG-001 control x")), 1, "DG-001", "base");
    expectRed(one(spec("- DG-001: x"), tests("DG-001 x")), 1, "DG-001", "base");
    expectGreen(one(spec("- DG-001: x"), tests("DG-001 x", "DG-001 control x")));
  });

  it("is red when the promise has no test", () => {
    expectRed(one(spec("- DG-001: x"), tests("DG-001 control other")), 1, "DG-001", "base");
  });

  it("is red when the promise has no control", () => {
    expectRed(one(spec("- DG-001: x"), tests("DG-001 does x")), 1, "DG-001", "base");
  });

  it("is red when the test is for another id (control: the same id is green)", () => {
    expectRed(one(spec("- DG-001: x"), tests("DG-002 does x", "DG-002 control y")), 2, "DG-001");
    expectGreen(one(spec("- DG-002: x"), tests("DG-002 does x", "DG-002 control y")));
  });

  it("does not count a title that only has the id as its prefix", () => {
    expectRed(one(spec("- DG-001: x"), tests("DG-0011 does x", "DG-0011 control y")), 2, "DG-001");
    expectGreen(one(spec("- DG-001: x"), tests("DG-001 does x", "DG-001 control y")));
  });

  it("reads the title of a test, of an it and of single quotes", () => {
    expectGreen(one(spec("- DG-001: x"), "test('DG-001 does x', () => {});\nit('DG-001 control y', () => {});"));
  });

  it("counts a test that is in a folder under the module, and not one of a folder that only starts like it", () => {
    const body = { "base/SPEC.md": spec("- DG-001: x") };
    expectGreen(promises({ ...body, "base/src/deep/a.test.ts": tests("DG-001 a", "DG-001 control b") }, ["base"]));
    expectRed(promises({ ...body, "base-x/a.test.ts": tests("DG-001 a", "DG-001 control b") }, ["base"]), 2, "DG-001");
  });

  it("does not count a test of another module", () => {
    expectRed(promises({ "base/SPEC.md": spec("- DG-001: x"), "other/SPEC.md": "", "other/a.test.ts": tests("DG-001 a", "DG-001 control b") }, ["base", "other"]), 2, "DG-001", "base");
  });

  it("does not count a file that is not a *.test.ts", () => {
    expectRed(promises({ "base/SPEC.md": spec("- DG-001: x"), "base/a.ts": tests("DG-001 a", "DG-001 control b") }, ["base"]), 2, "DG-001");
  });

  it("is red for each promise that is missing something and names each", () => {
    expectRed(one(spec("- DG-001: x", "- DG-002: y"), tests("DG-001 a", "DG-001 control b")), 2, "DG-002");
  });

  it("looks only in the SPEC.md of the module folders that the module tree gives", () => {
    expectGreen(promises({ "stray/SPEC.md": spec("- DG-001: x"), "base/SPEC.md": spec("nothing") }, ["base"]));
  });
});

describe("the form of an id", () => {
  const withId = (line: string) => one(spec(line), tests("DG-001 a", "DG-001 control b"));

  it("is red for a line that looks like a promise with an id of the wrong form", () => {
    expectRed(withId("- DG-01: x"), 1, "DG-01");
  });

  it("is green for the same line with an id of the right form", () => {
    expectGreen(withId("- DG-001: x"));
  });

  it("does not take a plain bullet for a promise", () => {
    expectGreen(withId("- a plain bullet: with a colon"));
    expectGreen(withId("A line that says - DG-01: in the middle"));
  });
});

describe("a promise-like list item", () => {
  const withLine = (line: string) => one(spec(line), tests("DG-001 a", "DG-001 control b"));

  it.each(["- DG-001a: x", "- DG001: x", "- D1-001: x", "- DG_001: x", "- DGX-001: x", "- DG-1: x", "- dg-001: x", "- Dg-001: x", "- DG-001A: x", "- UTF-8: x", "- V8: x"])("is red for %s", (line) => {
    expectRed(withLine(line), 1, line.slice(2, line.indexOf(":")), "base");
  });

  it.each(["- NOTE: x", "- Item 3: x", "- XML: x", "- dg: x", "- 2024: x", "- DG-001 x: y"])("is green for %s (not promise-like)", (line) => {
    expectGreen(withLine(line));
  });

  it("is red on its own line and does not hide the promise that is next to it", () => {
    expectRed(withLine("- DG-001a: x\n- DG-001: y"), 1, "DG-001a");
  });
});

describe("a test title in a comment", () => {
  const hold = (text: string) => promises({ "base/SPEC.md": spec("- DG-001: x"), "base/a.test.ts": text }, ["base"]);
  const live = 'it("DG-001 a", () => {});\nit("DG-001 control b", () => {});\n';

  it("is not a test or a control when it is in a // comment", () => {
    expectRed(hold('// it("DG-001 a", () => {});\n// it("DG-001 control b", () => {});\n'), 2, "DG-001");
    expectRed(hold('it("DG-001 a", () => {}); // it("DG-001 control b", () => {});\n'), 1, "DG-001");
  });

  it("is not a test or a control when it is in a block comment", () => {
    expectRed(hold('/* it("DG-001 a", () => {}); */\n/*\n it("DG-001 control b", () => {});\n*/\n'), 2, "DG-001");
    expectRed(hold('/** test("DG-001 a", () => {}) */ it("DG-001 control b", () => {});\n'), 1, "DG-001");
  });

  it("is a test when it is next to a comment and when the comment marks are inside a string (control)", () => {
    expectGreen(hold(`// a comment\n${live}/* another */\n`));
    expectGreen(hold('it("DG-001 a // not a comment", () => {});\nit("DG-001 control /* b */", () => {});\n'));
    expectGreen(hold("it('DG-001 a', () => {}); /* c */ it(`DG-001 control b`, () => {});\n"));
  });
});

describe("a test title next to a regular expression or a comment mark", () => {
  const hold = (text: string) => promises({ "base/SPEC.md": spec("- DG-001: x"), "base/a.test.ts": text }, ["base"]);
  const live = 'it("DG-001 a", () => {});\nit("DG-001 control b", () => {});\n';

  it("does not take a quote of a regular expression for the start of a string", () => {
    expectRed(hold("const re = /it's/;\n// it(\"DG-001 a\", () => {});\n// it(\"DG-001 control b\", () => {});\n"), 2, "DG-001");
    expectGreen(hold(`const re = /it's/;\n${live}`));
  });

  it("reads a test and a control after a regular expression with a quote or a comment mark in it", () => {
    expectGreen(hold(`const re = /["]/;\n${live}`));
    expectGreen(hold(`const re = /^[/*]+$/;\n${live}`));
    expectGreen(hold('const re = /["]/;\nit("DG-001 see http://x", () => {});\nit("DG-001 control see http://x", () => {});\n'));
  });

  it("does not count it.skip, it.todo or any call that is not a call of the identifier it or test (a skipped test does not keep a promise)", () => {
    expectRed(hold('it.skip("DG-001 a", () => {});\nit.todo("DG-001 control b");\n'), 2, "DG-001");
    expectRed(hold('test.skip("DG-001 a", () => {});\ntest.only("DG-001 control b", () => {});\n'), 2, "DG-001");
  });

  it("does not count it.each or test.each, and a title that is not a plain string", () => {
    expectRed(hold('it.each(["a"])("DG-001 a", () => {});\ntest.each([1])("DG-001 control b", () => {});\n'), 2, "DG-001");
    expectRed(hold("it(`DG-001 a ${1}`, () => {});\nit(name, () => {});\n"), 2, "DG-001");
    expectGreen(hold("it(`DG-001 a`, () => {});\nit(`DG-001 control b`, () => {});\n"));
  });
});

describe("an id that is used twice", () => {
  it("is red in one SPEC.md (control: two different ids are green)", () => {
    const titles = tests("DG-001 a", "DG-001 control b", "DG-002 a", "DG-002 control b");
    expectRed(one(spec("- DG-001: x", "- DG-001: y"), titles), null, "DG-001");
    expectGreen(one(spec("- DG-001: x", "- DG-002: y"), titles));
  });

  it("is red in two modules (control: different ids are green)", () => {
    const files = (second: string) => ({
      "a/SPEC.md": spec("- DG-001: x"),
      "a/t.test.ts": tests("DG-001 a", "DG-001 control b"),
      "b/SPEC.md": spec(`- ${second}: y`),
      "b/t.test.ts": tests("DG-001 a", "DG-001 control b", "DG-002 a", "DG-002 control b"),
    });
    expectRed(promises(files("DG-001"), ["a", "b"]), null, "DG-001");
    expectGreen(promises(files("DG-002"), ["a", "b"]));
  });
});

describe("a duplicated id in two modules", () => {
  const files = {
    "a/SPEC.md": spec("- DG-001: x"),
    "a/t.test.ts": tests("DG-001 a", "DG-001 control b"),
    "b/SPEC.md": spec("- DG-001: y"),
    "b/t.test.ts": tests("DG-001 a", "DG-001 control b"),
  };

  it("names the later one of the folders and gives the same findings whatever the order of the module tree", () => {
    const forward = promises(files, ["a", "b"]);
    const backward = promises(files, ["b", "a"]);
    expectRed(forward, 1, "DG-001", "b/SPEC.md");
    expect(backward).toEqual(forward);
  });

  it("is the order of the folders and not of the list (a folder that starts with the other is the earlier one)", () => {
    const nested = { ...files, "ab/SPEC.md": files["b/SPEC.md"], "ab/t.test.ts": files["b/t.test.ts"], "a/SPEC.md": files["a/SPEC.md"] };
    const forward = promises(nested, ["a", "ab"]);
    expectRed(forward, 1, "DG-001", "ab/SPEC.md");
    expect(promises(nested, ["ab", "a"])).toEqual(forward);
  });
});

describe("a module without a promise", () => {
  it("is not looked at", () => {
    expectGreen(promises({ "a/SPEC.md": spec("# a", "- not an id") }, ["a"]));
  });
});

describe("a verdict that cannot be reached", () => {
  const body = { "base/SPEC.md": spec("- DG-001: x"), "base/a.test.ts": tests("DG-001 a", "DG-001 control b") };

  it("gives no verdict when the module tree file is not there", () => {
    expectNoVerdict(run(["m.json", "tree"], inTree(body)));
  });

  it("gives no verdict when the module tree file is not JSON", () => {
    expectNoVerdict(run(["m.json", "tree"], { "m.json": "{not json", ...inTree(body) }));
  });

  it("gives no verdict when a module folder that it lists is not there (control: a folder that is there is green)", () => {
    expectNoVerdict(promises({ ...body, "other/a.ts": "" }, ["base", "gone"]));
    expectGreen(promises({ ...body, "other/a.ts": "" }, ["base", "other"]));
  });

  it("gives no verdict when the tree is not there", () => {
    expectNoVerdict(run(["m.json", "tree"], { "m.json": modulesOf("base") }));
  });

  it("gives no verdict for a list without a module", () => {
    expectNoVerdict(run(["m.json", "tree"], { "m.json": JSON.stringify({ modules: [] }), ...inTree(body) }));
  });

  it.each([
    ["empty", ""],
    ["a trailing slash", "base/"],
    ["a leading ./", "./base"],
    ["a .. segment", "base/../base"],
    ["a leading ..", "../tree/base"],
    ["a leading slash", "/base"],
    ["a backslash", "base\\src"],
    ["a // segment", "base//src"],
    ["a . segment", "base/./src"],
  ])("gives no verdict for a dir with %s (control: the canonical dir is green)", (_name, dir) => {
    const files = { ...body, "base/src/x.ts": "" };
    expectNoVerdict(run(["m.json", "tree"], { "m.json": JSON.stringify({ modules: [{ name: "base", dir }] }), ...inTree(files) }));
    expectGreen(promises(files, ["base"]));
  });

  it("is green for a module folder without a SPEC.md", () => {
    expectGreen(promises({ ...body, "other/a.ts": "" }, ["other"]));
  });
});
