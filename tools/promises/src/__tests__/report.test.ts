import { describe, it } from "vitest";
import { expectGreen, expectNoVerdict, expectRed, inTree, modulesOf, promises, reportFiles, reportNamed, reportOf, run, spec, tests, treeRoot } from "./support.ts";
import type { Files } from "./support.ts";

type Row = readonly [string, string];
const rows = (...titles: string[]): Row[] => titles.map((title) => [title, "passed"]);
const files = { "base/SPEC.md": spec("- DG-001: x"), "base/a.test.ts": tests("DG-001 a", "DG-001 control b") };
const withReport = (report: string, body: Files = files, dirs: string[] = ["base"]) => promises(body, dirs, report);
const passed: readonly [Row, Row] = [["DG-001 a", "passed"], ["DG-001 control b", "passed"]];

// A report is judged by the test files of the modules that have a promise: each file has an entry that passed, with tests that all passed.
describe("the report of vitest: the files of the modules that have a promise", () => {
  it("is green when the file passed and holds the test and the control", () => {
    expectGreen(withReport(reportOf(...passed)));
  });

  it("is green without a report even when the tests have no status to give", () => {
    expectGreen(promises(files, ["base"]));
  });

  it("is red when the test failed (control: passed is green)", () => {
    expectRed(withReport(reportOf(["DG-001 a", "failed"], passed[1])), 1, "base/a.test.ts");
  });

  it("is red when the control failed", () => {
    expectRed(withReport(reportOf(passed[0], ["DG-001 control b", "failed"])), 1, "base/a.test.ts");
  });

  it("is red when the status of the entry is not passed, though all its tests passed (control: passed is green)", () => {
    expectRed(withReport(reportFiles(["base/a.test.ts", passed, "failed"])), 1, "base/a.test.ts");
  });

  it("is red when a test failed, though the status of the entry says passed (control: all passed is green)", () => {
    expectRed(withReport(reportFiles(["base/a.test.ts", [passed[0], ["DG-001 control b", "failed"]], "passed"])), 1, "base/a.test.ts");
    expectGreen(withReport(reportFiles(["base/a.test.ts", passed, "passed"])));
  });

  it("is red when the entry has no test, though its status is passed (control: one test is green)", () => {
    const body = { ...files, "base/b.test.ts": tests("other") };
    expectRed(withReport(reportFiles(["base/a.test.ts", passed], ["base/b.test.ts", [], "passed"]), body), 1, "base/b.test.ts");
    expectGreen(withReport(reportFiles(["base/a.test.ts", passed], ["base/b.test.ts", rows("other")]), body));
  });

  it("is red when a second file of the module failed to load (no test in its entry), naming the file (control: it loaded is green)", () => {
    const body = { ...files, "base/b.test.ts": tests("DG-001 second") };
    expectRed(withReport(reportFiles(["base/a.test.ts", passed], ["base/b.test.ts", []]), body), null, "base/b.test.ts");
    expectGreen(withReport(reportFiles(["base/a.test.ts", passed], ["base/b.test.ts", rows("DG-001 second")]), body));
  });

  it("is red when a file of the module is not in the report, even a file that holds no promise test (control: it is in the report)", () => {
    const body = { ...files, "base/b.test.ts": tests("other") };
    expectRed(withReport(reportFiles(["base/a.test.ts", passed]), body), 1, "base/b.test.ts");
    expectGreen(withReport(reportFiles(["base/a.test.ts", passed], ["base/b.test.ts", rows("other")]), body));
  });

  it("is red when a file is deeper in the folder of the module and is not in the report (control: it is)", () => {
    const body = { ...files, "base/deep/c.test.ts": tests("other") };
    expectRed(withReport(reportFiles(["base/a.test.ts", passed]), body), 1, "base/deep/c.test.ts");
    expectGreen(withReport(reportFiles(["base/a.test.ts", passed], ["base/deep/c.test.ts", rows("other")]), body));
  });

  it("is red for no entry at all", () => {
    expectRed(withReport(JSON.stringify({ testResults: [] })), null, "base/a.test.ts");
  });
});

describe("the report of vitest: a test that is not run, in a file of a promise", () => {
  const holding = (...extra: string[]) => ({ ...files, "base/a.test.ts": `${files["base/a.test.ts"]}\n${extra.join("\n")}` });

  it.each([
    ["it.skip", "it.skip('DG-001 skipped', () => {});", "DG-001 skipped", "skipped"],
    ["it.todo", "it.todo('DG-001 later');", "DG-001 later", "todo"],
    ["a test that is pending", "it('DG-001 wait', () => {});", "DG-001 wait", "pending"],
    ["a test that is disabled", "it('DG-001 off', () => {});", "DG-001 off", "disabled"],
  ])("is red for %s (control: the same test that passed is green)", (_name, line, title, status) => {
    expectRed(withReport(reportOf(...passed, [title, status]), holding(line)), null, "base/a.test.ts");
    expectGreen(withReport(reportOf(...passed, [title, "passed"]), holding(line)));
  });

  it("is red when only some of the tests that it.each makes failed (control: all passed is green)", () => {
    const body = holding("it.each([1, 2])('DG-001 each %i', () => {});");
    expectRed(withReport(reportOf(...passed, ["DG-001 each 1", "passed"], ["DG-001 each 2", "failed"]), body), 1, "base/a.test.ts");
    expectGreen(withReport(reportOf(...passed, ...rows("DG-001 each 1", "DG-001 each 2")), body));
  });

  it("is red when the test of a promise is skipped (control: passed is green)", () => {
    expectRed(withReport(reportOf(["DG-001 a", "skipped"], passed[1])), null, "base/a.test.ts");
  });
});

describe("the report of vitest: a test or a control of a promise must be among the tests of the files of its module", () => {
  const miss = (report: string) => withReport(report);

  it("is red when the test is not in the file (control: it is)", () => {
    expectRed(miss(reportOf(passed[1])), 1, "DG-001", "test");
  });

  it("is red when the control is not in the file (control: it is)", () => {
    expectRed(miss(reportOf(passed[0])), 1, "DG-001", "control");
  });

  it("is red when both are not in the file, one finding for each kind", () => {
    expectRed(miss(reportOf(...rows("other"))), 2, "DG-001");
  });

  it("is red when only a test of another id is in the file (DG-0011 is not DG-001)", () => {
    expectRed(miss(reportOf(...rows("DG-0011 a", "DG-0011 control b"))), 2, "DG-001");
  });

  it("is one finding for each id and kind (a promise with the test missing, a promise with the control missing)", () => {
    const body = { "base/SPEC.md": spec("- DG-001: x", "- DG-002: y"), "base/a.test.ts": tests("DG-001 a", "DG-001 control b", "DG-002 a", "DG-002 control b") };
    expectRed(withReport(reportOf(...rows("DG-001 control b", "DG-002 a")), body), 2, "DG-001");
    expectRed(withReport(reportOf(...rows("DG-001 control b", "DG-002 a")), body), 2, "DG-002");
    expectGreen(withReport(reportOf(...rows("DG-001 a", "DG-001 control b", "DG-002 a", "DG-002 control b")), body));
  });

  it("is one finding for each id and kind that is not in the files (a control for one id, a test and a control for the other)", () => {
    const body = { "base/SPEC.md": spec("- DG-001: x", "- DG-002: y"), "base/a.test.ts": tests("DG-001 other") };
    expectRed(promises(body, ["base"]), 3, "DG-002");
    expectRed(promises({ ...body, "base/b.test.ts": tests("DG-002 a", "DG-002 control b") }, ["base"]), 1, "DG-001");
  });

  it("is green when the test is in one file of the module and the control in another (control: the control in no file is red)", () => {
    const body = { "base/SPEC.md": spec("- DG-001: x"), "base/x.test.ts": tests("DG-001 a"), "base/y.test.ts": tests("DG-001 control b") };
    expectGreen(withReport(reportFiles(["base/x.test.ts", rows("DG-001 a")], ["base/y.test.ts", rows("DG-001 control b")]), body));
    expectRed(withReport(reportFiles(["base/x.test.ts", rows("DG-001 a")], ["base/y.test.ts", rows("other")]), body), 1, "DG-001", "control");
  });

  it("is red when the title is only in the report of a file of another module (control: it is in the file of its own module)", () => {
    const body = { "a/SPEC.md": spec("- DG-001: x"), "a/x.test.ts": tests("DG-001 a", "DG-001 control b"), "b/SPEC.md": spec("- EH-001: y"), "b/x.test.ts": tests("EH-001 a", "EH-001 control b", "DG-001 a", "DG-001 control b") };
    const other = rows("EH-001 a", "EH-001 control b", "DG-001 a", "DG-001 control b");
    expectRed(withReport(reportFiles(["a/x.test.ts", rows("other")], ["b/x.test.ts", other]), body, ["a", "b"]), 2, "DG-001");
    expectGreen(withReport(reportFiles(["a/x.test.ts", passed], ["b/x.test.ts", other]), body, ["a", "b"]));
  });

  it("is red when the file of the module is not in the report and a file of another module that is not a target holds the title (control: it is in the report)", () => {
    const body = { "a/SPEC.md": spec("- DG-001: x"), "a/x.test.ts": tests("DG-001 a", "DG-001 control b"), "b/x.test.ts": tests("DG-001 a", "DG-001 control b") };
    expectRed(withReport(reportFiles(["b/x.test.ts", passed]), body, ["a", "b"]), null, "a/x.test.ts");
    expectGreen(withReport(reportFiles(["b/x.test.ts", passed], ["a/x.test.ts", passed]), body, ["a", "b"]));
  });
});

describe("the report of vitest: the file of an entry is the path from the tree, and no other", () => {
  it("is not the file of the module when the same relative path is under another module (b/a/x.test.ts is not a/x.test.ts; control: a/x.test.ts is)", () => {
    const body = { "a/SPEC.md": spec("- DG-001: x"), "a/x.test.ts": tests("DG-001 a", "DG-001 control b"), "b/SPEC.md": spec("- EH-001: y"), "b/a/x.test.ts": tests("EH-001 a", "EH-001 control b") };
    const other = ["b/a/x.test.ts", rows("EH-001 a", "EH-001 control b")] as const;
    expectRed(withReport(reportFiles(other, ["a/x.test.ts", [], "passed"]), body, ["a", "b"]), null, "a/x.test.ts");
    expectRed(withReport(reportFiles(other), body, ["a", "b"]), null, "a/x.test.ts");
    expectGreen(withReport(reportFiles(other, ["a/x.test.ts", passed]), body, ["a", "b"]));
  });

  it.each([
    ["a path with a prefix on the folder", `${treeRoot}/xbase/a.test.ts`],
    ["a file of another folder", `${treeRoot}/other/a.test.ts`],
    ["a path with a suffix", `${treeRoot}/base/a.test.ts.map`],
    ["a path from a tree that has this one as a prefix", `${treeRoot}x/base/a.test.ts`],
    ["a path with a folder in front of the tree", `/work${treeRoot}/base/a.test.ts`],
    ["the tree of another place", "/elsewhere/tree/base/a.test.ts"],
  ])("does not match an entry that is %s (control: the path under the tree is matched)", (_name, name) => {
    expectRed(withReport(reportNamed([name, passed])), null, "base/a.test.ts");
    expectGreen(withReport(reportNamed([`${treeRoot}/base/a.test.ts`, passed])));
  });

  describe("the tree that is given", () => {
    const at = (tree: string) => {
      const kept = Object.fromEntries(Object.entries(files).map(([path, text]) => [`${tree}/${path}`, text]));
      return (name: string) => run(["m.json", tree, "rep.json"], { "m.json": modulesOf("base"), "rep.json": reportNamed([name, passed]), ...kept });
    };

    it("is a relative path: the entry is under it once it is made absolute (control: an entry under another place is red)", () => {
      expectGreen(at("tree")(`${treeRoot}/base/a.test.ts`));
      expectRed(at("tree")("/base/a.test.ts"), null, "base/a.test.ts");
    });

    it("is an absolute path (control: an entry under the tree of the relative form is red)", () => {
      expectGreen(at("/work/tree")("/work/tree/base/a.test.ts"));
      expectRed(at("/work/tree")(`${treeRoot}/base/a.test.ts`), null, "base/a.test.ts");
    });

    it("ends with a slash (control: the entry is not matched when it is not under the tree)", () => {
      expectGreen(at("/work/tree/")("/work/tree/base/a.test.ts"));
      expectRed(at("/work/tree/")("/work/tree2/base/a.test.ts"), null, "base/a.test.ts");
    });
  });

  it.each(["base/a.test.ts", "", "./base/a.test.ts", `${treeRoot}/./base/a.test.ts`, `${treeRoot}/base/../base/a.test.ts`, `${treeRoot}//base/a.test.ts`, `${treeRoot}/base/a.test.ts/`])("gives no verdict for an entry named by a relative path, the empty path or an absolute path that is not canonical: %j (control: the absolute path is green)", (name) => {
    expectNoVerdict(withReport(reportNamed([name, passed])));
    expectGreen(withReport(reportNamed([`${treeRoot}/base/a.test.ts`, passed])));
  });

  it("gives no verdict for a relative name of an entry that is not a target (control: absolute is green)", () => {
    expectNoVerdict(withReport(reportNamed([`${treeRoot}/base/a.test.ts`, passed], ["other.test.ts", rows("x")])));
    expectNoVerdict(withReport(reportNamed([`${treeRoot}/base/a.test.ts`, passed], ["/elsewhere/./other.test.ts", rows("x")])));
    expectGreen(withReport(reportNamed([`${treeRoot}/base/a.test.ts`, passed], ["/elsewhere/other.test.ts", rows("x")])));
  });

  it("gives no verdict for two entries of one file (control: one entry is green)", () => {
    const name = `${treeRoot}/base/a.test.ts`;
    expectNoVerdict(withReport(reportNamed([name, passed], [name, passed])));
    expectGreen(withReport(reportNamed([name, passed])));
  });

  it("gives no verdict for two entries of one file that is not in the tree (control: two files is green)", () => {
    const name = "/elsewhere/z.test.ts";
    expectNoVerdict(withReport(reportNamed([`${treeRoot}/base/a.test.ts`, passed], [name, rows("z")], [name, rows("z")])));
    expectGreen(withReport(reportNamed([`${treeRoot}/base/a.test.ts`, passed], [name, rows("z")], ["/elsewhere/y.test.ts", rows("z")])));
  });
});

describe("the report of vitest: a test that is not run, anywhere in the report", () => {
  const withOther = (other: readonly [string, string]) => withReport(reportFiles(["base/a.test.ts", passed], ["elsewhere/o.test.ts", [other]]));

  it.each(["skipped", "pending", "todo", "disabled"])("is red for a test with the status %s in a file that is not a target (control: passed is green)", (status) => {
    expectRed(withOther(["other", status]), 1);
    expectGreen(withOther(["other", "passed"]));
  });

  it("is green for a failed test in a file that is not a target (only a test that is not run is red anywhere)", () => {
    expectGreen(withOther(["other", "failed"]));
  });

  it("is red for a test that is not run in a module without a promise too (the folder is not a target, the rule is for the whole report)", () => {
    const body = { ...files, "c/c.test.ts": tests("other") };
    expectRed(withReport(reportFiles(["base/a.test.ts", passed], ["c/c.test.ts", [["other", "todo"]]]), body, ["base", "c"]), 1);
  });

  it("is green for a file of a module without a promise that is not in the report (it is not a target)", () => {
    const body = { ...files, "c/c.test.ts": tests("other") };
    expectGreen(withReport(reportFiles(["base/a.test.ts", passed]), body, ["base", "c"]));
  });
});

describe("a report that cannot be judged", () => {
  it.each([
    ["not JSON", "not json"],
    ["a list", "[]"],
    ["no testResults", "{}"],
    ["testResults that is not a list", '{"testResults": 1}'],
    ["a file without assertionResults", `{"testResults": [{"name": "${treeRoot}/base/a.test.ts", "status": "passed"}]}`],
    ["a file without a status", `{"testResults": [{"name": "${treeRoot}/base/a.test.ts", "assertionResults": []}]}`],
    ["an entry without a name", '{"testResults": [{"status": "passed", "assertionResults": [{"title": "DG-001 a", "status": "passed"}]}]}'],
    ["an assertion without a status", `{"testResults": [{"name": "${treeRoot}/base/a.test.ts", "status": "passed", "assertionResults": [{"title": "DG-001 a"}]}]}`],
    ["an assertion without a title", `{"testResults": [{"name": "${treeRoot}/base/a.test.ts", "status": "passed", "assertionResults": [{"status": "passed"}]}]}`],
  ])("gives no verdict for %s", (_name, text) => {
    expectNoVerdict(withReport(text));
  });

  it("gives no verdict when the report is not there", () => {
    expectNoVerdict(run(["m.json", "tree", "rep.json"], { "m.json": modulesOf("base"), ...inTree(files) }));
  });
});
