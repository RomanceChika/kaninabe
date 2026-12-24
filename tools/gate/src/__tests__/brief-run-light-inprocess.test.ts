import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { briefRun } from "../brief-run/run.ts";
import { realLocal } from "../local-pass/local.ts";
import { tree } from "./brief-run-support.ts";
import { BRIEF } from "./judge-repo.ts";

// ST-122: the light stop of brief-run, in process (the tests of brief-form-light.test.ts run the command as another process).
// The row of Done when holds a command, to show that nothing of the brief is run.
const light = `# Brief ST-99: a change

Version 1.

Started: 2026-12-24T00:00Z

Kind: stopper

Needs: none

## 1. Goal

- a

## 4. Scope

- may change: none
- must not change: none
- named:

| path | change | why named |
|---|---|---|
| ${BRIEF} | add | brief |

## 8. Done when

| state | expected |
|---|---|
| \`touch ran\` | b |

## 12. Stops

- none
`;

const edit = (from: string, to: string): string => {
  expect(light).toContain(from);
  return light.replace(from, to);
};

const run = async (source: string) => {
  const t = tree(source);
  const lines: string[] = [];
  const io = { read: () => undefined, out: (line: string) => lines.push(line) };
  const code = await briefRun([t.file], realLocal(t.root, process.env), io);
  return { code, lines, output: lines.join("\n"), ran: existsSync(path.join(t.root, "ran")) };
};

describe("brief-run on the light form, in process (ST-122)", () => {
  it("stops on a brief in the form with one line that says why, and runs nothing", async () => {
    const { code, lines, output, ran } = await run(light);
    expect(code).toBe(2);
    expect(lines.filter((l) => l.includes("light form"))).toHaveLength(1);
    expect(output).not.toMatch(/^[78]\.[0-9]+ (green|red|unjudged) /m);
    expect(ran).toBe(false);
  });

  it.each([
    ["the head", edit("Needs: none\n\n", "")],
    ["the first line of Goal", edit("## 1. Goal\n\n- a", "## 1. Goal\n\na")],
    ["the table of Done when", edit("|---|---|\n| `touch", "| `touch")],
    ["number of columns in a row of Done when", edit("` | b |", "` | b | c |")],
    ["second row of Done when, of one column", edit("` | b |\n", "` | b |\n| c |\n")],
    ["end of a row of Done when, with no bar", edit("` | b |", "` | b")],
    ["table of Done when of one column", edit("| state | expected |\n|---|---|\n| `touch ran` | b |", "| state |\n|---|\n| `touch ran` |")],
  ])("stops on a light brief with a broken %s as on a brief it cannot read", async (_name, source) => {
    const { code, output, ran } = await run(source);
    expect(code).toBe(2);
    expect(output).toContain("could not run");
    expect(output).not.toContain("light form");
    expect(ran).toBe(false);
  });
});
