import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "vitest";
import { brief, facts, touch, tree } from "./brief-run-support.ts";

describe("brief-run arguments (ST-56, item 9)", () => {
  it.each([
    "--items 9", "--items 7 --items 7", "--items 7 --when planning",
    "--when later", "--when planning --when planning",
    "--items 7 --only 3", "--items 8 --only 01", "--items 7 --only 0",
    "--items 7 --only 1 --only 1", "--timeout 0", "--timeout -1", "--timeout 1.5",
    "--timeout 010", "--timeout 10 --timeout 10", "--var foo=1", "--var =1",
    "--var A", "--var A=1 --var A=2", "--var", "--items", "--only", "--when", "--timeout",
    "--unknown 7",
  ])("stops before any command for %s", (options) => {
    const t = tree(brief([[touch]], [[touch]]));
    t.stop([t.file, ...t.markArgs, ...options.split(" ")], { sha: "optional" });
  });

  it("requires --items even when both items have an entry 3", () => {
    const t = tree(brief([[touch], [touch], [touch]], [[touch], [touch], [touch]]));
    t.stop([t.file, ...t.markArgs, "--only", "3"], { sha: "optional" });
  });

  it("stops outside a git work tree", () => {
    const t = tree(brief([[touch]]), "outside.md", false);
    t.stop([t.file, ...t.markArgs], { sha: "optional" });
  });

  it("prints no digest for a missing path", () => {
    const t = tree(brief([[touch]]));
    t.stop(["missing/" + t.file, ...t.markArgs], { sha: "absent" });
  });

  it("stops if a file blocks the log folder", () => {
    const t = tree(brief([[touch]]));
    const dir = path.join(t.root, t.logs);
    mkdirSync(path.dirname(dir), { recursive: true });
    writeFileSync(dir, "blocked");
    t.stop([t.file, ...t.markArgs], { repair: () => unlinkSync(dir) });
  });
});

describe("brief-run selection", () => {
  it("stops if no condition matches", () => {
    const t = tree(brief([[touch]], [[touch]]));
    t.stop([t.file, ...t.markArgs, "--when", "on the PR"]);
  });

  it("selects only planning conditions with --when alone and ignores other names", () => {
    const t = tree(brief([["echo $BASE"]], [
      ["echo $LATER", "exit 0", "before the push"], ["echo first"],
      ["echo $HEAD_SHA", "exit 0", "on the PR"], ["echo second"],
    ]));
    t.check(t.run([t.file, "--when", "planning"]), 0,
      [["8.2", "green", 0, "first\n"], ["8.4", "green", 0, "second\n"]]);
  });

  it.each(["before the push", "on the PR"])("selects item 8 with --when %s", (when) => {
    const t = tree(brief([["false"]], [["false"], ["true", "exit 0", when]]));
    t.check(t.run([t.file, "--items", "8", "--when", when]), 0, [["8.2", "green", 0, ""]]);
  });

  it.each(["7", "8"])("selects one entry by its number within item %s", (item) => {
    const t = tree(brief([["echo $SKIP"], ["echo seven"]], [["false"], ["echo eight"]]));
    t.check(t.run([t.file, "--items", item, "--only", "2"]), 0,
      [[item + ".2", "green", 0, item === "7" ? "seven\n" : "eight\n"]]);
  });
});

describe("brief-run names and values", () => {
  it.each(['echo "$NOT_GIVEN_VAR"', 'echo "$BASE $BASE_NOW"', 'echo "${HEAD_SHA}"', 'echo "${NAME:-x}"',
    "echo '$QUOTED'", "echo $HOME"])("checks every selected entry before running 7.1 for %s", (cmd) => {
    const t = tree(brief([[touch], [cmd]]));
    const vars = cmd.includes("$BASE") ? ["--var", "BASE=given"] : [];
    const name = cmd.match(/[A-Z][A-Z0-9_]*/g)?.at(-1);
    t.stop([t.file, ...t.markArgs, ...vars], { options: [...vars, "--var", name + "=given"] });
  });

  it("ignores positional, lower-case and workflow expressions and accepts an unused variable", () => {
    const t = tree(brief([["echo '$2 $name ${{ github.sha }}'"]]));
    t.check(t.run([t.file, ...facts, "--var", "UNUSED=1"]), 0,
      [["7.1", "green", 0, "$2 $name ${{ github.sha }}\n"]]);
  });

  it("inherits the calling environment without --var", () => {
    const t = tree(brief([["printenv KANINABE_ST56_PROBE"]]));
    t.check(t.run([t.file, ...facts]), 0, [["7.1", "green", 0, "1\n"]]);
  });

  it("passes literal environment values, splits once, allows empty and overrides HOME", () => {
    const value = "a 'quote' \"double\" $HOME";
    const t = tree(brief([["printenv HOME"], ["printenv A"], ["printenv EMPTY"],
      ['echo "$V2_X"'], ['echo "${HEAD_SHA} ${NAME:-x}"']]));
    t.check(t.run([t.file, ...facts, "--var", "HOME=x", "--var", "A=b=c", "--var", "EMPTY=",
      "--var", "V2_X=" + value, "--var", "HEAD_SHA=abc", "--var", "NAME=given"]), 0, [
      ["7.1", "green", 0, "x\n"], ["7.2", "green", 0, "b=c\n"], ["7.3", "green", 0, "\n"],
      ["7.4", "green", 0, value + "\n"], ["7.5", "green", 0, "abc given\n"],
    ]);
  });
});

describe("brief-run checks the whole brief before selection", () => {
  it.each([
    ["## 12. Stops", "## 13. Stops", "7"],
    ["- none", "- none\r", "7"],
    ["  measured:", "  missing:", "8"],
    ["   when: planning", "   when: later", "7"],
  ])("stops on a fault at %s", (from, to, item) => {
    const source = brief([[touch]], [[touch]]);
    const t = tree(source.replace(from, to));
    t.stop([t.file, ...t.markArgs, "--items", item], { source, options: ["--items", item] });
  });

  it("stops before the marker for an unclosed span in the selected facts", () => {
    const source = brief([[touch], ["echo later"]]);
    const t = tree(source.replace("`echo later`", "`echo later"));
    t.stop([t.file, ...t.markArgs, ...facts], { source, options: facts });
  });

  it("runs both items despite faults in the header, goal and base (rules 2, 4, 5)", () => {
    const t = tree(brief([["echo fact"]], [["echo condition"]])
      .replace("Version 1.", "Version invalid")
      .replace("- Check the pull request.", "No bullet")
      .replace("- needs: none", ""));
    t.check(t.run([t.file]), 0, [["7.1", "green", 0, "fact\n"], ["8.1", "green", 0, "condition\n"]]);
  });

  for (const item of ["7", "8"]) {
    it.each([" true", " `true", " ``", " `true`x", " `true`\tnote", "  `true`", "`true`",
      "\t`true`", " `true\n   `"])("rejects command:%j in unselected item " + item, (bad) => {
      const source = item === "7" ? brief([["true"]], [[touch]]) : brief([[touch]], [["true"]]);
      const t = tree(source.replace("command: `true`", "command:" + bad));
      const options = ["--items", item === "7" ? "8" : "7"];
      t.stop([t.file, ...t.markArgs, ...options], { source, options });
    });
  }
});
