import { beforeEach, describe, expect, it } from "vitest";
import { briefScope } from "../brief-scope.ts";
import { KINDS } from "../input.ts";
import type { ScopeInput } from "../input.ts";
import { BRIEF, briefText } from "./judge-repo.ts";
import { input, MARKER, show } from "./support.ts";

// Load in the test lifecycle so every basis case runs even before the implementation exists.
let briefForm: typeof import("../brief-form.ts").briefForm;
beforeEach(async () => {
  ({ briefForm } = await import("../brief-form.ts"));
});

const text = briefText();
const scope = (value: string, over: Partial<ScopeInput> = {}) => input({
  kind: "stopper", unit: "ST-99", paths: [BRIEF, "records/ST-99.json"],
  briefScope: { text: value, changes: [BRIEF, "records/ST-99.json"].map((path) => ({ path, status: "A" as const })) },
  ...over,
});

const lineOf = (value: string, part: string): number => {
  const index = value.split("\n").findIndex((line) => line.includes(part));
  expect(index, part).toBeGreaterThanOrEqual(0);
  return index + 1;
};

const check = (given: ScopeInput, ...errors: [string, (number | string | undefined)?][]) => {
  const found = briefForm(given);
  expect(JSON.stringify(found)).not.toContain(MARKER);
  expect(found).toHaveLength(errors.length);
  for (const [rule, at] of errors) {
    // Omit the locator only when the same rule is broken more than once.
    const line = typeof at === "string" ? lineOf(given.briefScope?.text ?? "", at) : at;
    const message = line === undefined ? expect.stringMatching(/^line \d+$/) : `line ${line}`;
    expect(found).toContainEqual({ rule: `brief-form-${rule}`, path: BRIEF, message });
  }
};

describe("whole file shared with brief-scope (ST-55, rule 1)", () => {
  it.each([
    "", "x\ry", "x\r",
    "x\u0085", "x\u0085 ", "x\u0085\t", "x\u0085 \t", "\u0085",
    "\u0085```", "\u0085~~~", "\ufeff```", "\ufeff~~~",
    "x\u00a0", "x\u00a0 \t", "x\u3000", "x\ufeff", "x\u2028", "x\u000b", "x\u000c",
    "  ```ts", "\t~~~~", "\u00a0```", "\u3000~~~",
  ].map((line) => [show(line), line] as const))("rejects %s once", async (_name, line) => {
    const value = line ? text + line + "\n" : "";
    const given = scope(value);
    check(given, ["file", line ? text.split("\n").length : 1]);
    const { wholeFileBroken } = await import("../brief-text.ts");
    expect(wholeFileBroken(value)).toBe(true);
    expect(briefScope(given).map((f) => f.rule)).toEqual(["brief-unreadable"]);
  });

  it.each([
    "x\u0085y", "x\ufeffy", "\u0085x", "\ufeffx",
    " `", "\t``", " ~", "\t~~", "a ``` b", "   ", "\t", " \t",
    "\u0085``", "\u0085~~",
  ].map((line) => [show(line), line] as const))("allows %s", async (_name, line) => {
    const value = text + line + "\n";
    const { wholeFileBroken } = await import("../brief-text.ts");
    expect(wholeFileBroken(value)).toBe(false);
    expect(briefScope(scope(value))).toEqual([]);
    check(scope(value));
  });

  it("reports multiple file breaks once and suppresses the other rules", () => {
    check(scope("wrong title\n~~~\n" + MARKER + "\r\n```"), ["file"]);
  });
});

const version = "Version 1.";
const started = "Started: 2026-12-14T00:55Z";
const kind = "Kind: stopper";
const castLine = (cast: string) => text.replace(started, `Cast: ${cast}\n${started}`);

describe("head and comparisons (2, 2k, 2c)", () => {
  it.each([
    ["ST-99:", "ST-98:", 1],
    [": " + MARKER, ":", 1],
    [version, "Version 3 (a note)", 2],
    [version, "", 1],
    [version, version + "\n" + version, 3],
    [started, "", 1],
    [started, started + "\n" + started, 4],
    ["00:55Z", "00:55:00Z", 3],
    [started + "\n" + kind, kind + "\n" + started, undefined],
    [kind, "", 1],
    [kind, "Kind: Stopper", 4],
    [kind, "Kind: foo", 4],
    [kind, "Kind: module\nKind: contract", 5],
    [kind, kind + "\n" + MARKER, 5],
    [started, "Cast: Astra Impl\n" + started, 3],
    [started, "Cast:\n" + started, 3],
    [started, "Cast: astraimpl\nCast: other\n" + started, 4],
  ] as const)("replacing %j with %j breaks only the head", (from, to, line) => {
    check(scope(text.replace(from, to)), ["head", line]);
  });

  it.each([text, "  \n" + text, text.replace(kind, kind + " "), text.replace(version, version + "\n\t\n"),
    text.replace("-12-14T", "-13-14T"), castLine("default")])("allows head %#", (value) => check(scope(value)));

  it.each(KINDS)("matches kind %s", (value) => {
    check(scope(text.replace(kind, "Kind: " + value), { kind: value }));
  });

  it.each(["default", "astraimpl", "x27"])("matches cast %s", (cast) => check(scope(castLine(cast), { cast })));
  const NAMING = "planner=a,implementer=b,reviewer-a=c-d,reviewer-b=a";
  it("matches a per-role naming of the same spelling (ST-107)", () => check(scope(castLine(NAMING), { cast: NAMING })));
  it("compares a naming with an omitted cast", () => check(scope(castLine(NAMING)), ["cast", 3]));
  it("compares an omitted line with a naming", () => check(scope(text, { cast: NAMING }), ["cast", 1]));
  it("compares a naming with a name, and a name with a naming, also for the same four actors", () => {
    check(scope(castLine(NAMING), { cast: "astraimpl" }), ["cast", 3]);
    check(scope(castLine("astraimpl"), { cast: NAMING }), ["cast", 3]);
  });
  it("compares a naming with another naming of other actors or of another spelling", () => {
    check(scope(castLine(NAMING), { cast: NAMING.replace("planner=a", "planner=z") }), ["cast", 3]);
    check(scope(castLine(NAMING.replace("planner=a", "planner=z")), { cast: NAMING }), ["cast", 3]);
  });
  it.each([
    "planner=a,implementer=b,reviewer-a=c",
    "implementer=b,planner=a,reviewer-a=c,reviewer-b=d",
    "planner=a,planner=a,implementer=b,reviewer-a=c,reviewer-b=d",
    "planner=a, implementer=b,reviewer-a=c,reviewer-b=d",
  ])("takes a naming of the wrong form (%s) as a head error and does not compare it", (value) => {
    check(scope(castLine(value), { cast: "other" }), ["head", 3]);
  });
  it("matches an omitted line with explicit default", () => check(scope(text, { cast: "default" })));
  it("compares an omitted line with nondefault", () => check(scope(text, { cast: "astraimpl" }), ["cast", 1]));
  it("compares an explicit line with omitted cast", () => check(scope(castLine("astraimpl")), ["cast", 3]));
  it("compares kind independently", () => check(scope(text, { kind: "module" }), ["kind", 4]));
  it("counts a wrong unit and cast apart", () => {
    check(scope(castLine("astraimpl").replace("ST-99:", "OTHER:")), ["head", 1], ["cast", 3]);
  });
  it("suppresses only the malformed comparison", () => {
    check(scope(castLine("BAD"), { kind: "contract", cast: "other" }), ["head", 3], ["kind", 5]);
  });
});

const base = "## 2. Base";
const read = "## 3. Read";
const dev = "- dev: 0123456789abcdef0123456789abcdef01234567";
const needs = "- needs: none";
const facts = "## 7. Facts";
const command = "- command: `git status`";
const expected = "  expected: clean";
const measured = "  measured: clean";
const done = "## 8. Done when";
const first = "1. command: `npm test`";
const fails = "   fails when: a test fails";
const when = "   when: before the push";

describe("headings and bodies (3 to 7)", () => {
  it.each([
    [base, "", 1],
    [base, base + "\n" + base, lineOf(text, base) + 1],
    [base, read, undefined],
    [base, "##\n" + base, lineOf(text, base)],
    [base, "## 13. Extra\n" + base, lineOf(text, base)],
  ] as const)("replacing %s with %j suppresses rules 4 to 7", (from, to, line) => {
    const changed = text.replace(from, to);
    const value = to === read ? changed.replace(read + "\n- none", base + "\n- none") : changed;
    check(scope(value), ["headings", line]);
    const broken = value.replace("- Check", MARKER).replace(dev, "").replace(command, "").replace(first, "");
    check(scope(broken), ["headings", line]);
  });

  it.each([1, 3, 5, 6, 9, 10, 11, 12])("item %i needs a first bullet", (item) => {
    const heading = "## " + item + ".";
    const lines = text.split("\n");
    const start = lineOf(text, heading);
    const index = lines.findIndex((line, i) => i >= start && line.startsWith("- "));
    lines[index] = MARKER;
    check(scope(lines.join("\n")), ["body", index + 1]);
    lines[index] = "";
    check(scope(lines.join("\n")), ["body", start]);
  });

  it.each([
    ["body", read, read + "\n- given: a\n- given: b", "given: b"],
    ["base", dev, "", base],
    ["base", dev, dev.slice(0, -1), "- dev:"],
    ["base", dev, dev.toUpperCase().replace("DEV", "dev"), "- dev:"],
    ["base", dev, dev + "A", "- dev:"],
    ["base", dev, dev + "0", "- dev:"],
    ["base", dev, dev + "\n- dev: bad", "- dev: bad"],
    ["base", needs, "", base],
    ["base", needs, needs + "\n- needs: again", "needs: again"],
    ["facts", measured, measured + "\n- other: x", "- other:"],
    ["facts", measured, "", facts],
    ["facts", expected, "", facts],
    ["facts", [command, expected, measured].join("\n"), "", facts],
    ["facts", expected + "\n" + measured, measured + "\n" + expected, undefined],
    ["facts", expected, expected + "\n  expected: twice", "expected: twice"],
    ["facts", command, "  expected: early\n" + command, "early"],
    ["facts", command, "\tcomment\n" + command, "comment"],
    ["facts", command, "sentence\n" + command, "sentence"],
    ["facts", measured, measured + "\nsentence", "sentence"],
    ["conditions", first, "2. command: `later`", "2. command:"],
    ["conditions", when, when + "\n3. command: `skip`\n   expected: ok\n" + fails + "\n" + when, "3. command:"],
    ["conditions", first, "introduction", done],
    ["conditions", fails, "", done],
    ["conditions", "   expected: green", "", done],
    ["conditions", when, "", done],
    ["conditions", fails + "\n" + when, when + "\n" + fails, undefined],
    ["conditions", when, "   when: tomorrow", "tomorrow"],
    ["conditions", when, when + "\nsentence", "sentence"],
    ["conditions", when, when + "\n   when: planning", "when: planning"],
  ])("%s rejects %j replaced with %j", (rule, from, to, at) => {
    check(scope(text.replace(from, to)), [rule, at]);
  });

  it.each([
    [read, read + "\n- given: example"],
    [dev, dev + ". A sentence."],
    [needs, needs + "\nother line"],
    [base, "### Note\n" + base],
    ["- named:", MARKER],
    [expected, expected + "\n\twhen: continuation\n  more"],
    [first, "A sentence. Another.\n" + first],
    [fails, fails + "\n  measured: continuation"],
    [when, "   when: planning"],
    [when, "   when: on the PR"],
  ])("allows %s replaced with %j", (from, to) => check(scope(text.replace(from, to))));

  it("counts independent rules once each", () => {
    const value = text.replace(dev, "").replace(measured, "").replace(fails, "").replaceAll("- none", MARKER);
    check(scope(value), ["body"], ["base", base], ["facts", facts], ["conditions", done]);
  });
});

describe("one finding per rule", () => {
  const green = "   expected: green";
  const fact = [expected, measured].join("\n");
  const condition = [green, fails, when].join("\n");

  it.each([
    ["facts", measured, ["", command, expected]],
    ["facts", fact, [measured, expected, "sentence"]],
    ["facts", fact, [expected, "sentence"]],
    ["facts", fact, [expected, "  expected: twice", measured, "sentence"]],
    ["conditions", condition, [fails, green, when, "sentence"]],
    ["conditions", condition, [fails, green, "   when: tomorrow"]],
    ["conditions", condition, [green, fails, "sentence"]],
    ["conditions", condition, [green, fails, "   fails when: twice", when, "sentence"]],
  ] as const)("%s reports one finding for multiple breaks in %j replaced by %j", (rule, from, lines) => {
    check(scope(text.replace(from, lines.join("\n"))), [rule]);
  });

  it("two facts that both lack measured give one finding of rule 6", () => {
    const two = [command, expected, command, expected].join("\n");
    check(scope(text.replace([command, expected, measured].join("\n"), two)), ["facts"]);
  });
});

describe("applicability", () => {
  it.each(["A", "M", "T"] as const)("judges %s", (status) => {
    check(scope("", { briefScope: { text: "", changes: [{ path: BRIEF, status }] } }), ["file", 1]);
  });
  it("skips another unit's change", () => check(scope("", { briefScope: { text: "", changes: [{ path: "docs/handoffs/ST-1.md", status: "A" }] } })));
  it("skips a missing unit", () => check(scope("", { unit: undefined })));
  it("skips a missing brief", () => check(input({ kind: "module", unit: "ST-99" })));
});
