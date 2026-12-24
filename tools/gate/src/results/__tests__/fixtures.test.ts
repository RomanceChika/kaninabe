import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readRoot } from "../../../../shared/src/__tests__/read-root.ts";
import { fake } from "../../__tests__/support.ts";
import { main } from "../../main.ts";
import { baseFiles } from "./support.ts";

// The recorded result sets of `tools/gate/results/fixtures/` through the command line (brief S0-2b-R1, items 1 and 8.1 and 8.2): the seven that are refused, and the one that is complete.

interface Expected {
  readonly command: string;
  readonly exit: number;
  readonly findings: readonly { readonly rule: string; readonly path: string }[];
}

const hasString = (value: object, key: string): boolean => key in value && typeof Reflect.get(value, key) === "string";
const isFinding = (value: unknown): boolean => typeof value === "object" && value !== null && hasString(value, "rule") && hasString(value, "path");
const isExpected = (value: unknown): value is Expected =>
  typeof value === "object" && value !== null && hasString(value, "command") && typeof Reflect.get(value, "exit") === "number"
  && Array.isArray(Reflect.get(value, "findings")) && Reflect.get(value, "findings").every(isFinding);

const dir = new URL("../../../../gate/results/fixtures/", import.meta.url);
const names = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
const REFUSED = ["job-missing", "neutral", "other-base", "other-head", "other-workflow", "skipped", "workflow-changed"];

const expectedOf = (name: string): Expected => {
  const path = `tools/gate/results/fixtures/${name}/expected.json`;
  const value: unknown = JSON.parse(readRoot(path));
  if (!isExpected(value)) throw new Error(`${path} does not fit`);
  return value;
};

describe("the recorded result sets through the command line", () => {
  it("are the seven refused sets and the one complete set, and nothing else", () => {
    expect(names).toEqual(["green", ...REFUSED].sort());
  });

  it.each(REFUSED)("%s is red and names one finding", (name) => {
    const expected = expectedOf(name);
    expect(expected.command).toBe("results");
    expect(expected.exit).toBe(1);
    expect(expected.findings).toHaveLength(1);
  });

  it("green is green", () => {
    expect(expectedOf("green")).toEqual({ command: "results", exit: 0, findings: [] });
  });

  it("the seven refused sets name seven different rules", () => {
    expect(new Set(REFUSED.map((name) => expectedOf(name).findings[0]?.rule)).size).toBe(7);
  });

  it.each(names)("%s gives its expected verdict", (name) => {
    const path = `tools/gate/results/fixtures/${name}`;
    const expected = expectedOf(name);
    const f = fake({ ...baseFiles(), [`${path}/input.json`]: readRoot(`${path}/input.json`) });
    expect(main([expected.command, `${path}/input.json`], f.io)).toBe(expected.exit);
    const lines = f.out.slice(0, -1).map((l) => l.slice(0, l.indexOf(":")));
    expect(lines).toEqual(expected.findings.map((x) => `${x.rule} ${x.path}`));
  });
});
