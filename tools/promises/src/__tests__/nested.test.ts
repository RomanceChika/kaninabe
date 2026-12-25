import { describe, it } from "vitest";
import { expectGreen, expectRed, promises, reportFiles, spec, tests } from "./support.ts";

const passed = [["DG-001 a", "passed"], ["DG-001 control b", "passed"]] as const;
const own = tests("DG-001 a", "DG-001 control b");
const dirs = ["conformance", "conformance/reference"];
const child = { "conformance/reference/SPEC.md": "# reference\n" };

// A module whose folder holds the folder of another module of the list: the test files under the folder of the child are not the parent's.
describe("a module in the folder of another module: the test of a promise", () => {
  it("is red for the parent when the test and the control are only under the folder of the child", () => {
    const body = { "conformance/SPEC.md": spec("- DG-001: x"), "conformance/reference/a.test.ts": own };
    expectRed(promises(body, dirs), 2, "DG-001", "conformance");
  });

  it("is green when the same test is in the folder of the parent itself (control: red when it is only in the child)", () => {
    expectGreen(promises({ ...child, "conformance/SPEC.md": spec("- DG-001: x"), "conformance/a.test.ts": own }, dirs));
    expectRed(promises({ "conformance/SPEC.md": spec("- DG-001: x"), "conformance/reference/a.test.ts": own }, dirs), 2, "DG-001");
  });

  it("is red for the parent when the test is in a grandchild (control: in the parent is green)", () => {
    const three = ["a", "a/b", "a/b/c"];
    const middle = { "a/b/SPEC.md": "# b\n" };
    expectRed(promises({ "a/SPEC.md": spec("- DG-001: x"), "a/b/c/x.test.ts": own, ...middle }, three), 2, "DG-001");
    expectGreen(promises({ ...middle, "a/b/c/z.test.ts": tests("other"), "a/SPEC.md": spec("- DG-001: x"), "a/x.test.ts": own }, three));
  });

  it("is red for the parent when the test is in a grandchild and there is no module in between (control: in the parent itself is green)", () => {
    const skip = ["a", "a/b/c"];
    const grand = { "a/b/c/SPEC.md": "# c\n" };
    expectRed(promises({ ...grand, "a/SPEC.md": spec("- DG-001: x"), "a/b/c/x.test.ts": own }, skip), 2, "DG-001");
    expectGreen(promises({ ...grand, "a/SPEC.md": spec("- DG-001: x"), "a/x.test.ts": own }, skip));
  });

  it("is judged by the list of modules and not by names: without the child in the list, its folder is the parent's", () => {
    const body = { "conformance/SPEC.md": spec("- DG-001: x"), "conformance/reference/a.test.ts": own };
    expectGreen(promises(body, ["conformance"]));
  });

  it("does not take a folder that only starts like the child for the child (path segments, not a string prefix)", () => {
    const body = { ...child, "conformance/SPEC.md": spec("- DG-001: x"), "conformance/reference-x/a.test.ts": own };
    expectGreen(promises(body, dirs));
  });

  it("does not take a sibling folder with a common prefix for a child: both modules keep their own tests", () => {
    const body = {
      "conformance/SPEC.md": spec("- DG-001: x"),
      "conformance/a.test.ts": own,
      "conformance-x/SPEC.md": spec("- DG-002: x"),
      "conformance-x/a.test.ts": tests("DG-002 a", "DG-002 control b"),
    };
    expectGreen(promises(body, ["conformance", "conformance-x"]));
    expectRed(promises({ ...body, "conformance/a.test.ts": tests("DG-002 a", "DG-002 control b") }, ["conformance", "conformance-x"]), 2, "DG-001");
  });
});

describe("a module in the folder of another module: the report", () => {
  const body = {
    ...child,
    "conformance/SPEC.md": spec("- DG-001: x"),
    "conformance/a.test.ts": own,
    "conformance/reference/c.test.ts": tests("other"),
  };

  it("does not take a test file of the child for a target of the parent (control: the file of the parent itself is a target)", () => {
    expectGreen(promises(body, dirs, reportFiles(["conformance/a.test.ts", passed])));
    expectRed(promises(body, dirs, reportFiles(["conformance/reference/c.test.ts", [["other", "passed"]]])), null, "conformance/a.test.ts");
  });

  it("does not take a test file of a grandchild for a target of the parent", () => {
    const deep = { "a/SPEC.md": spec("- DG-001: x"), "a/x.test.ts": own, "a/b/c/y.test.ts": tests("other") };
    expectGreen(promises(deep, ["a", "a/b", "a/b/c"], reportFiles(["a/x.test.ts", passed])));
  });

  it("checks the promises of the child as a module of its own, with the files under its folder", () => {
    const both = { ...body, "conformance/reference/SPEC.md": spec("- DG-002: y"), "conformance/reference/c.test.ts": tests("DG-002 a", "DG-002 control b") };
    const passedChild = [["DG-002 a", "passed"], ["DG-002 control b", "passed"]] as const;
    expectGreen(promises(both, dirs, reportFiles(["conformance/a.test.ts", passed], ["conformance/reference/c.test.ts", passedChild])));
    expectRed(promises(both, dirs, reportFiles(["conformance/a.test.ts", passed])), null, "conformance/reference/c.test.ts", "reference");
  });

  it("does not take a file of a folder that only starts like the child out of the targets of the parent", () => {
    const near = { ...body, "conformance/reference-x/d.test.ts": tests("other") };
    expectRed(promises(near, dirs, reportFiles(["conformance/a.test.ts", passed])), 1, "conformance/reference-x/d.test.ts");
  });
});
