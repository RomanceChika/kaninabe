import { describe, expect, it } from "vitest";
import { DONE, architecture, bookWith, check, stageOne } from "./support.ts";
import type { Outcome } from "../main.ts";
import { Stop } from "../stop.ts";

const generateRow = "| `generate` | `cli` | 1 | F-14a |";
const oracleRow = "| `oracle` | `conformance` | 2 | F-14b |";

describe("routes are checked at a stage, on the tree that was given", () => {
  it("is green when the routes that are due are served and the later ones are not, and the book agrees with gate.routes", () => {
    expect(check({})).toEqual({ code: 0, out: "dist-check: green\n", err: "", started: ["bin/kaninabe.mjs verify", "bin/kaninabe.mjs generate", ...["check:migrations", "check:exposure", "setup", "samples:db", "oracle"].map((c) => `bin/kaninabe.mjs ${c}`)] });
  });

  it("is red, and names the route, when a route that is due exits with a code that is not 0", () => {
    const report = check({ outcome: (c) => (c === "generate" ? { kind: "done", code: 1, stderr: "" } : stageOne(c)) });
    expect(report).toMatchObject({
      code: 1,
      out: "dist-check: route generate (target cli, since 1) is not served at stage 1: it exited with 1\ndist-check: 1 finding(s)\n",
      err: "",
    });
  });

  const refused = (permission: string | undefined): Outcome => ({
    kind: "done",
    code: 1,
    stderr: `Error [ERR_ACCESS_DENIED]: Access to this API has been restricted\n  code: 'ERR_ACCESS_DENIED',${permission === undefined ? "" : `\n  permission: '${permission}',`}\n  resource: '/x'`,
  });

  it.each([
    ["FileSystemRead", "it reads a file that is not in the exported tree"],
    ["FileSystemWrite", "it writes a file that is not in the exported tree"],
    ["ChildProcess", "it starts a process, which is refused (a process that is not node, or node with its options removed, is not held to the exported tree)"],
    ["WorkerThreads", "it starts a worker thread, which is refused"],
    ["Net", "node refused it an action that the exported tree does not allow"],
    [undefined, "node refused it an action that the exported tree does not allow"],
  ])("says what node refused (%s) when it refused the route", (permission, why) => {
    const report = check({ outcome: (c) => (c === "verify" ? refused(permission) : stageOne(c)) });
    expect(report.out).toBe(`dist-check: route verify (target cli, since 1) is not served at stage 1: ${why}\ndist-check: 1 finding(s)\n`);
    expect(report.code).toBe(1);
  });

  it("is red when a signal ended a route that is due", () => {
    const report = check({ outcome: (c) => (c === "verify" ? { kind: "done", code: null, stderr: "" } : stageOne(c)) });
    expect(report.out).toContain("route verify (target cli, since 1) is not served at stage 1: it did not end with an exit code\n");
    expect(report.code).toBe(1);
  });

  it("is red when a route is served before its stage, and green at the stage it is due (control)", () => {
    const early = check({ outcome: (c) => (c === "check:migrations" ? DONE : stageOne(c)) });
    expect(early.out).toBe("dist-check: route check:migrations (target cli, since 4) is served at stage 1, before its stage\ndist-check: 1 finding(s)\n");
    expect(early.code).toBe(1);
    expect(check({ outcome: (c) => (c === "check:migrations" ? DONE : stageOne(c)) }, ["a.json", "book.md", "4", "tree"]).out).not.toContain("check:migrations");
  });

  it("holds every route that is due to be served (five are not, at stage 4), and calls the two that are served early at stage 0", () => {
    const late = check({}, ["a.json", "book.md", "4", "tree"]);
    expect(late.code).toBe(1);
    expect(late.out.split("\n").slice(0, -2)).toEqual([
      ...["check:migrations", "check:exposure"].map((c) => `dist-check: route ${c} (target cli, since 4) is not served at stage 4: it exited with 2`),
      ...["setup", "samples:db", "oracle"].map((c) => `dist-check: route ${c} (target conformance, since 2) is not served at stage 4: it exited with 2`),
    ]);
    const none = check({}, ["a.json", "book.md", "0", "tree"]);
    expect(none.out).toBe(
      "dist-check: route verify (target cli, since 1) is served at stage 0, before its stage\ndist-check: route generate (target cli, since 1) is served at stage 0, before its stage\ndist-check: 2 finding(s)\n",
    );
  });
});

describe("the bin of the package", () => {
  it.each([
    ["a string", JSON.stringify({ bin: "bin/one.mjs" }), "bin/one.mjs"],
    ["an object with kaninabe", JSON.stringify({ bin: { other: "bin/other.mjs", kaninabe: "bin/two.mjs" } }), "bin/two.mjs"],
  ])("is given the command of each route when it is %s", (_name, text, bin) => {
    const report = check({ files: { "tree/package.json": text } });
    expect(report.code).toBe(0);
    expect(report.started[0]).toBe(`${bin} verify`);
  });

  it.each([
    ["no bin", "{}"],
    ["an object without kaninabe", JSON.stringify({ bin: { other: "bin/other.mjs" } })],
  ])("serves no route, and starts none, when the package has %s", (_name, text) => {
    const report = check({ files: { "tree/package.json": text } });
    expect(report.started).toEqual([]);
    expect(report.code).toBe(1);
    expect(report.out).toBe(
      "dist-check: route verify (target cli, since 1) is not served at stage 1: the package of the tree has no bin\ndist-check: route generate (target cli, since 1) is not served at stage 1: the package of the tree has no bin\ndist-check: 2 finding(s)\n",
    );
  });
});

describe("no verdict is reached, and nothing is said on the standard output", () => {
  const stops: [string, Parameters<typeof check>[0], readonly string[] | undefined, string][] = [
    ["the stage is not a whole number", {}, ["a.json", "book.md", "one", "tree"], "dist-check: the stage is not a whole number\n"],
    ["the stage is negative", {}, ["a.json", "book.md", "-1", "tree"], "dist-check: the stage is not a whole number\n"],
    ["the stage has a fraction", {}, ["a.json", "book.md", "1.5", "tree"], "dist-check: the stage is not a whole number\n"],
    ["architecture.json cannot be read", {}, ["none.json", "book.md", "1", "tree"], "dist-check: cannot read architecture.json\n"],
    ["the book cannot be read", {}, ["a.json", "none.md", "1", "tree"], "dist-check: cannot read the book\n"],
    ["the tree has no package.json", {}, ["a.json", "book.md", "1", "nothing"], "dist-check: cannot read the package.json of the tree\n"],
    ["architecture.json is not JSON", { files: { "a.json": "{" } }, undefined, "dist-check: architecture.json is not JSON\n"],
    ["architecture.json has no gate", { files: { "a.json": "{}" } }, undefined, "dist-check: architecture.json does not have the gate section of its schema\n"],
    ["the form of distribution is not git-tag", { files: { "a.json": architecture.replace('"form": "git-tag"', '"form": "npm"') } }, undefined, "dist-check: gate.distribution.form is npm, and only git-tag is checked\n"],
    ["the package.json is not JSON", { files: { "tree/package.json": "[" } }, undefined, "dist-check: the package.json of the tree is not JSON\n"],
    ["the bin of the package is not a path", { files: { "tree/package.json": '{"bin":3}' } }, undefined, "dist-check: the package.json of the tree does not have a usable bin\n"],
    ["a route does not end", { outcome: (c: string): Outcome => (c === "generate" ? { kind: "timeout" } : stageOne(c)) }, undefined, "dist-check: route generate did not end in time\n"],
  ];

  it.each(stops)("exits 2 when %s", (_name, scenario, argv, err) => {
    expect(check(scenario, argv)).toMatchObject({ code: 2, out: "", err });
  });

  it("exits 2, and says why, when a route cannot be held to the tree (a Stop that the program of the real Io throws)", () => {
    const report = check({ outcome: () => { throw new Stop("the tree has a link"); } });
    expect(report).toMatchObject({ code: 2, out: "", err: "dist-check: the tree has a link\n" });
  });

  it("exits 2, and says what was thrown, when something that nothing planned for is thrown", () => {
    const report = check({ outcome: () => { throw new Error("boom"); } });
    expect(report).toMatchObject({ code: 2, out: "", err: "dist-check: boom\n" });
  });

  it.each([[[]], [["a.json", "book.md", "1"]], [["a.json", "book.md", "1", "tree", "more"]]])("prints the usage, and exits 2, for the arguments %j", (argv) => {
    expect(check({}, argv)).toMatchObject({ code: 2, out: "usage: dist-check <architecture> <book> <stage> <tree>\n", err: "", started: [] });
  });
});

describe("the route table of section 26 of the book is compared with gate.routes", () => {
  const red = (book: string): { code: number; out: string } => {
    const { code, out } = check({ files: { "book.md": book } });
    return { code, out };
  };

  it("is red when the book lacks the row of a route", () => {
    expect(red(bookWith(`${generateRow}\n`, ""))).toEqual({ code: 1, out: "dist-check: the book has no row for route generate (target cli, since 1)\ndist-check: 1 finding(s)\n" });
  });

  it("is red when the book has a route twice", () => {
    expect(red(bookWith(`${generateRow}\n`, `${generateRow}\n${generateRow}\n`)).out).toBe("dist-check: the book has 2 rows for route generate (target cli, since 1)\ndist-check: 1 finding(s)\n");
  });

  it.each([
    ["target", oracleRow.replace("`conformance`", "`cli`"), "target cli, since 2, row F-14b"],
    ["since", oracleRow.replace("| 2 |", "| 3 |"), "target conformance, since 3, row F-14b"],
    ["row", oracleRow.replace("F-14b", "F-14a"), "target conformance, since 2, row F-14a"],
  ])("is red when the %s of a row differs, and says what the book says", (_name, row, says) => {
    expect(red(bookWith(oracleRow, row))).toEqual({
      code: 1,
      out: `dist-check: the book row of route oracle (target conformance, since 2) differs: it says ${says}\ndist-check: 1 finding(s)\n`,
    });
  });

  it("is red when the book has a row for a route that gate.routes does not have", () => {
    expect(red(bookWith(`${oracleRow}\n`, `${oracleRow}\n| \`extra\` | \`cli\` | 1 | F-1 |\n`)).out).toBe(
      "dist-check: the book has a row for route extra, which gate.routes does not have\ndist-check: 1 finding(s)\n",
    );
  });

  it("is green when the rows are in another order, without backticks, and the separator is written another way (control)", () => {
    const plain = bookWith(`${generateRow}\n${"| `check:migrations` | `cli` | 4 | F-22 |"}\n`, "| check:migrations | cli | 4 | F-22 |\n| generate | cli | 1 | F-14a |\n").replace("|---|---|---|---|", "|:--|--:|:-:|---|");
    expect(red(plain)).toEqual({ code: 0, out: "dist-check: green\n" });
  });

  it("does not take a table of another header for the route table", () => {
    const other = bookWith("| command | target | since | row |", "| name | target | since | row |");
    expect(check({ files: { "book.md": other } })).toMatchObject({ code: 2, err: "dist-check: section 26 of the book has no route table (header: command, target, since, row)\n" });
  });
});

describe("the book cannot be read", () => {
  it.each([
    ["has no section 26", "# a book\n\n## 25. before\n", "dist-check: the book has no section 26\n"],
    ["has no route table", "## 26. Final\n\n| a | b |\n|---|---|\n| 1 | 2 |\n", "dist-check: section 26 of the book has no route table (header: command, target, since, row)\n"],
    ["has a row of 3 cells", "## 26. Final\n\n| command | target | since | row |\n|---|---|---|---|\n| verify | cli | 1 |\n", 'the row "| verify | cli | 1 |" does not have 4 cells'],
    ["has a row of 5 cells", `## 26. Final\n\n| command | target | since | row |\n|---|---|---|---|\n| verify | cli | 1 | F | G |\n`, 'the row "| verify | cli | 1 | F | G |" does not have 4 cells'],
    ["has a stage that is not a number", `## 26. Final\n\n| command | target | since | row |\n|---|---|---|---|\n| verify | cli | one | F |\n`, 'the row "| verify | cli | one | F |" has a stage that is not a whole number'],
    ["has a block that is not closed", "## 26. Final\n\n<!-- generated:x -->\n", "the generated block x is not closed"],
  ])("exits 2 when it %s", (_name, text, says) => {
    const report = check({ files: { "book.md": text } });
    expect(report).toMatchObject({ code: 2, out: "", started: [] });
    expect(report.err).toContain(says);
  });
});
