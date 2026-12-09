import { describe, expect, it } from "vitest";
import { main } from "../../main.ts";
import { capture, localOf, reasonLine, repos } from "./support.ts";

const make = repos();
const USAGE = [
  "usage: gate <freeze|pr-scope|review-record|collect|basis|judge> <input.json>",
  "       gate local-pass run <base>",
];
const H = "1".repeat(40);

const attempt = (args: readonly string[], withLocal = true): { code: number; out: string[] } => {
  const repo = make();
  repo.commit({ "base.txt": "b\n" }, "base");
  const c = capture();
  const local = localOf(repo);
  return { code: main(args, c.io, local.sys, withLocal ? local : undefined), out: c.out };
};

describe("the command line of gate local-pass (ST-26a, 4.1)", () => {
  const wrong: [string, string[]][] = [
    ["no word", ["local-pass"]],
    ["another word", ["local-pass", "other", H]],
    ["run without a base", ["local-pass", "run"]],
    ["run with an extra argument", ["local-pass", "run", H, "extra"]],
    ["run with a base that is not hex", ["local-pass", "run", "zz"]],
    ["run with a short base", ["local-pass", "run", "1".repeat(39)]],
    ["run with a base in capitals", ["local-pass", "run", "A".repeat(40)]],
    ["check is another word in this PR", ["local-pass", "check", H, "/a", "/b"]],
  ];
  for (const [name, args] of wrong) {
    it(`prints the usage lines and ends with 2: ${name}`, () => {
      const r = attempt(args);
      expect(r.out).toEqual(USAGE);
      expect(r.code).toBe(2);
    });
  }

  it("local-pass without the interface prints the usage", () => {
    const r = attempt(["local-pass", "run", H], false);
    expect(r.out).toEqual(USAGE);
    expect(r.code).toBe(2);
  });
  it("the other commands print both lines too (an unknown command, no file)", () => {
    expect(attempt(["unknown"]).out).toEqual(USAGE);
    expect(attempt([]).out).toEqual(USAGE);
    expect(attempt(["freeze"]).out).toEqual(USAGE);
  });
  it("run <base> reaches the command: a base that is not a commit stops with a reason of its own", () => {
    const r = attempt(["local-pass", "run", H]);
    expect(r.out).toEqual([reasonLine("the base or the head is not a commit of this repository")]);
    expect(r.code).toBe(2);
  });
});
