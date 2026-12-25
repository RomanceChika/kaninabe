import { describe, expect, it } from "vitest";
import { at, expectGreen, expectNoVerdict, expectRed, inTree, modulesOf, noteOf, notes, num, promises, reportOf, run, spec, tests } from "./support.ts";

describe("inputs that the first tests do not reach", () => {
  it("gives no verdict for a bindings line that is not a key line, and skips a comment and a blank line", () => {
    expectNoVerdict(run(["playbooks", "b.yaml", "docs"], { "b.yaml": "x:\n\tmodel: a\n", "docs/a.md": "a" }));
    expectGreen(run(["playbooks", "b.yaml", "docs"], { "b.yaml": '# a comment\n\nx:\n  model: "alpha"\n', "docs/a.md": "none" }));
  });

  it("gives no verdict for a bindings value that opens a quote and does not close it", () => {
    expectNoVerdict(run(["playbooks", "b.yaml", "docs"], { "b.yaml": 'x:\n  model: "alpha\n', "docs/a.md": "a" }));
  });

  it("gives no verdict for a module tree without a list of modules", () => {
    expectNoVerdict(run(["m.json", "tree"], { "m.json": "{}", "tree/a": "" }));
  });

  it("keeps two identical findings, one for each place", () => {
    expectRed(notes({ "m/SPEC.md": `${noteOf("x")} ${noteOf("x")}\n` }), 2, "m/SPEC.md", num(1));
  });

  it("orders the findings that have no line before those of the same file that have one, and the files by their names", () => {
    const body = { "base/SPEC.md": spec("- DG-001: x"), "base/a.test.ts": tests("DG-001 a", "DG-001 control b") };
    const report = reportOf(["DG-001 control b", "passed"], ["zeta", "todo"]);
    const named = (reportFile: string) => run(["m.json", "tree", reportFile], { "m.json": modulesOf("base"), [reportFile]: report, ...inTree(body) });
    // the report is named like the SPEC.md, so one file holds a finding with a line and one without
    const same = named("base/SPEC.md");
    expectRed(same, null, "zeta");
    expectRed(same, null, "DG-001", num(1));
    expect(at(same, "zeta")).toBeLessThan(at(same, "DG-001"));
    // two files: the order is the order of the names, whether the report is before or after the SPEC.md
    const before = named("a-report.json");
    expect(at(before, "zeta")).toBeLessThan(at(before, "DG-001"));
    const after = named("z-report.json");
    expect(at(after, "DG-001")).toBeLessThan(at(after, "zeta"));
  });

  describe("the titles of a test file that is written in an odd way", () => {
    const hold = (text: string) => promises({ "base/SPEC.md": spec("- DG-001: x"), "base/a.test.ts": text }, ["base"]);
    const test = 'it("DG-001 a \\" // still a title", () => {});\n';
    const control = 'it("DG-001 control b", () => {});\n';

    it("reads a string that holds an escaped quote and a comment mark", () => {
      expectGreen(hold(test + control));
    });

    it("does not read a control in a comment that is not closed, a block comment or a line comment (control: the same text closed)", () => {
      expectRed(hold(`${test}/* ${control}`), 1, "DG-001");
      expectRed(hold(`${test}// ${control.trim()}`), 1, "DG-001");
      expectGreen(hold(`${test}/* x */ ${control}`));
    });

    it("does not read a title of a string that is not closed", () => {
      expectRed(hold(`${test}it("DG-001 control b`), 1, "DG-001");
    });
  });

});
