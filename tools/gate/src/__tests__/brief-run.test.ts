import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import { brief, facts, touch, tree } from "./brief-run-support.ts";
import type { Row } from "./brief-run-support.ts";

describe("brief-run on the fixture briefs (ST-56, conditions 4 to 7)", () => {
  const fixture = (name: string) => {
    const file = "brief-run-" + name + ".md";
    return tree(readFileSync(path.join(import.meta.dirname, "brief-run-fixtures", file)),
      "tools/gate/src/__tests__/brief-run-fixtures/" + file);
  };

  it("judges the four facts in order and leaves the output in the log", () => {
    const t = fixture("green");
    const result = t.run([t.file, ...facts]);
    t.check(result, 0, [
      ["7.1", "green", 0, ""], ["7.2", "green", 1, ""],
      ["7.3", "unjudged", 5, "first\nsecond\n"], ["7.4", "green", 3, ""],
    ]);
    expect(result.output).not.toMatch(/first|second/);
  });

  it("returns 1 for a wrong exit code", () => {
    const t = fixture("red");
    t.check(t.run([t.file, ...facts]), 1, [["7.1", "red", 3, ""]]);
  });

  it.each(["unbound", "unreadable"])("stops before any entry for %s", (name) => {
    const t = fixture(name);
    // Keep the first call byte-for-byte on the fixture. Add the marker only to the repaired copy.
    const source = readFileSync(path.join(t.root, t.file), "utf8")
      .replace(/- command: `true`\n/, "- command: `" + touch + "`\n")
      .replace(/- command: true\n/, "- command: `true`\n");
    const options = name === "unbound" ? [...facts, "--var", "NOT_GIVEN_VAR=x"] : facts;
    t.stop([t.file, ...facts], { source, options });
  });
});

describe("brief-run judgement and order", () => {
  it("continues into item 8 after red and distinguishes silence from success", () => {
    const t = tree(brief([["false"], ["false", "no output"], ["true", "exit 0 (a note)"]],
      [["echo problem >&2", "no output"], ["false", "no output (a note)"], ["exit 12", "exit 12"]]));
    t.check(t.run([t.file]), 1, [
      ["7.1", "red", 1, ""], ["7.2", "green", 1, ""], ["7.3", "green", 0, ""],
      ["8.1", "red", 0, "problem\n"], ["8.2", "green", 1, ""], ["8.3", "green", 12, ""],
    ]);
  });

  it("leaves all other expected values unjudged even on exit 5", () => {
    const values = ["exit", "exit zero", "exit 0x", "exit -1", "exit 00", "exit 05", "exit 0,",
      "no outputs", "prints nothing", "No output", "no output.", "", " exit 0", " no output"];
    const t = tree(brief(values.map((value) => ["exit 5", value]), [["exit 5", "nospace"]])
      .replace("expected: nospace", "expected:exit 0"));
    const rows = values.map((_, i): Row => ["7." + (i + 1), "unjudged", 5, ""]);
    t.check(t.run([t.file]), 0, [...rows, ["8.1", "unjudged", 5, ""]]);
  });

  it("runs only the first span of facts and conditions and ignores names in explanations", () => {
    const t = tree(brief([["echo a"], ["echo done"]], [["echo b"], ["echo done"]])
      .replace("`echo a`", "`echo a` and `echo extra`")
      .replace("`echo b`", "`echo b` and `exit 3`")
      .replaceAll("`echo done`", "`echo done` (see `$UNBOUND`)"));
    t.check(t.run([t.file]), 0, [
      ["7.1", "green", 0, "a\n"], ["7.2", "green", 0, "done\n"],
      ["8.1", "green", 0, "b\n"], ["8.2", "green", 0, "done\n"],
    ]);
  });
});

// Compare the words beyond the common fields, including any note after the log path.
// Neither a different exit code nor punctuation alone explains the failure.
const redLine = (line: string) => {
  expect(line).toMatch(/\bred\b.*\.build\/logs\/brief-run\//);
  const fields = line.split(/\bred\b/)[1] ?? "";
  const numbers: string[] = fields.split(".build/")[0]?.match(/\d+/g) ?? [];
  const words: string[] = fields.replace(/\.build\/logs\/brief-run\/\S+/, "").match(/\p{L}+/gu) ?? [];
  return { numbers, words };
};

// The words of the entry's own command and expected value are not a statement of the tool.
const ownWords = (...texts: string[]) => new Set(texts.flatMap((text) => text.match(/\p{L}+/gu) ?? []));

const control = (t: ReturnType<typeof tree>, entries: Parameters<typeof brief>[0]) => {
  writeFileSync(path.join(t.root, t.file), brief(entries));
  const result = t.run([t.file, ...facts, "--only", String(entries.length)]);
  expect(result.code).toBe(1);
  expect(result.lines).toHaveLength(2);
  return redLine(String(result.lines[1]));
};

// A line that says a timeout or a failed write must also differ from the line of a death by any of these signals.
const signals = ["KILL", "TERM", "ALRM", "INT", "HUP", "XFSZ"];

describe("brief-run process and logs", () => {
  it("preserves large output, stderr and a final partial line without printing them", () => {
    const t = tree(brief([["head -c 1100000 /dev/zero | tr '\\000' x; echo tail; printf problem >&2"]]));
    const result = t.run([t.file, ...facts]);
    t.check(result, 0, [["7.1", "green", 0, "x".repeat(1100000) + "tail\nproblem"]]);
    expect(result.output).not.toMatch(/xxx|tail|problem/);
  });

  it("overwrites the same log and keeps the unselected log", () => {
    const t = tree(brief([['echo "$A"'], ["echo keep"]]));
    const [first, other] = t.check(t.run([t.file, ...facts, "--var", "A=first"]), 0,
      [["7.1", "green", 0, "first\n"], ["7.2", "green", 0, "keep\n"]]);
    const again = t.run([t.file, ...facts, "--only", "1", "--var", "A=x"]);
    expect(t.check(again, 0, [["7.1", "green", 0, "x\n"]])).toEqual([first]);
    expect(readFileSync(String(other), "utf8")).toBe("keep\n");
  });

  it("creates all selected logs empty before the first command", () => {
    const dir = ".build/logs/brief-run/ST-99";
    const t = tree(brief([[`find ${dir} -type f -empty | wc -l | grep -q '^2$'`]], [["true"]]));
    t.check(t.run([t.file]), 0, [["7.1", "green", 0, ""], ["8.1", "green", 0, ""]]);
  });

  it("marks a mid-run log write failure red and runs the next entry", () => {
    const command = "head -c 8192 /dev/zero";
    const t = tree(brief([["echo before"], [command, "ok"], ["echo after"]]));
    const result = t.run([t.file, ...facts], t.root, true);
    t.check(result, 1,
      [["7.1", "green", 0, "before\n"], ["7.2", "red"], ["7.3", "green", 0, "after\n"]]);
    const failed = redLine(String(result.lines[2]));
    const ordinary = control(t, [["echo before"], [command, "exit 1"]]);
    expect(ordinary.numbers).toEqual(["0", "1"]);
    expect(failed.words.filter((word) => !ownWords(command, "ok").has(word)).some((word) => !ordinary.words.includes(word))).toBe(true);
    for (const signal of signals) {
      const killed = control(t, [[`kill -${signal} $$`, "ok"]]);
      expect(failed.words.filter((word) => !ownWords(command, "ok").has(word)).some((word) => !killed.words.includes(word))).toBe(true);
    }
  });

  it("reads the path at the call site and runs at the work tree root with stdin closed", () => {
    const t = tree(brief([["pwd"], ["cat", "no output"]]), "sub/check.md");
    t.check(t.run(["check.md", ...facts], path.join(t.root, "sub")), 0,
      [["7.1", "green", 0, t.root + "\n"], ["7.2", "green", 0, ""]]);
  });

  it("hashes original bytes even for invalid UTF-8 in prose", () => {
    const t = tree(Buffer.concat([Buffer.from(brief([["true"]])), Buffer.from([45, 32, 255, 10])]));
    expect(t.run([t.file, ...facts]).lines[0]).toBe(t.digest);
  });

  it("marks a signal red despite silence and continues", () => {
    const t = tree(brief([["kill -TERM $$", "no output"], ["true"]]));
    t.check(t.run([t.file, ...facts]), 1, [["7.1", "red"], ["7.2", "green", 0, ""]]);
  });

  it("times out even an unjudged entry and kills descendants before they can write", async () => {
    const t = tree(brief([["(sleep 2; echo late > FILE) & wait", "ok"], ["echo next"]]));
    const result = t.run([t.file, ...facts, "--timeout", "1"]);
    t.check(result, 1, [["7.1", "red"], ["7.2", "green", 0, "next\n"]]);
    const timeout = redLine(String(result.lines[1]));
    // A signal may have no numeric exit code. Keep the ordinary control red even for zero.
    const code = timeout.numbers.length >= 2 ? Number(timeout.numbers[0]) : 1;
    const ordinary = control(t, [[`exit ${code}`, code === 0 ? "exit 1" : "exit 0"]]);
    expect(ordinary.numbers).toEqual([String(code), "0"]);
    expect(timeout.words.filter((word) => !ownWords("(sleep 2; echo late > FILE) & wait", "ok").has(word)).some((word) => !ordinary.words.includes(word))).toBe(true);
    for (const signal of signals) {
      const killed = control(t, [[`kill -${signal} $$`, "ok"]]);
      expect(timeout.words.filter((word) => !ownWords("(sleep 2; echo late > FILE) & wait", "ok").has(word)).some((word) => !killed.words.includes(word))).toBe(true);
    }
    await wait(4000);
    expect(existsSync(path.join(t.root, "FILE"))).toBe(false);
  }, 15000);

  it("returns at the deadline even when a descendant that left the process group holds the pipes", () => {
    const t = tree(brief([["node -e \"require('node:child_process').spawn('sleep', ['5'], { detached: true, stdio: 'inherit' }).unref()\"; echo hi", "ok"], ["echo next"]]));
    const started = Date.now();
    const result = t.run([t.file, ...facts, "--timeout", "1"]);
    expect(Date.now() - started).toBeLessThan(4000);
    t.check(result, 1, [["7.1", "red"], ["7.2", "green", 0, "next\n"]]);
  }, 15000);
});
