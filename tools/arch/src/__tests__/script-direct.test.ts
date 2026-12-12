import { describe, expect, it } from "vitest";
import { checkAll, greenSnapshot, withFile, withoutFile } from "./fixtures.ts";

const packageOf = (scripts: Record<string, string> | undefined): string => `${JSON.stringify(scripts === undefined ? { name: "x" } : { name: "x", scripts }, null, 2)}\n`;
const mine = (scripts: Record<string, string> | undefined) =>
  checkAll(withFile(greenSnapshot(), "package.json", packageOf(scripts))).filter((f) => f.check === "v3-script-direct");

describe("check v3-script-direct (brief ST-27, 4.4)", () => {
  it("is silent on the three scripts that call the runner with their own name", () => {
    expect(mine({ "v3:test": "node tools/quiet/src/cli.ts v3:test", "v3:typecheck": "node tools/quiet/src/cli.ts v3:typecheck", "v3:arch": "node tools/quiet/src/cli.ts v3:arch" })).toEqual([]);
  });

  it("names the script in a finding on package.json when a v3 script calls something else", () => {
    const found = mine({ "v3:test": "npx vitest run" });
    expect(found.map((f) => f.path)).toEqual(["package.json"]);
    expect(found[0]?.message).toContain("v3:test");
  });

  it("gives one finding per offending script, each naming its script", () => {
    const found = mine({ "v3:a": "x", "v3:b": "node tools/quiet/src/cli.ts v3:b", "v3:c": "y" });
    expect(found.length).toBe(2);
    expect(found.some((f) => f.message.includes("v3:a"))).toBe(true);
    expect(found.some((f) => f.message.includes("v3:c"))).toBe(true);
    expect(found.some((f) => f.message.includes("v3:b"))).toBe(false);
  });

  it("is red when a v3 script calls the runner with the name of another script", () => {
    expect(mine({ "v3:test": "node tools/quiet/src/cli.ts v3:arch" }).length).toBe(1);
  });

  it.each([
    ["a trailing space", "node tools/quiet/src/cli.ts v3:test "],
    ["a leading space", " node tools/quiet/src/cli.ts v3:test"],
    ["an extra argument", "node tools/quiet/src/cli.ts v3:test -t x"],
    ["no row name", "node tools/quiet/src/cli.ts"],
    ["another entry", "node tools/arch/src/cli.ts v3:test"],
    ["a chained command", "node tools/quiet/src/cli.ts v3:test && echo done"],
    ["an empty text", ""],
  ])("is red on a script with %s: the text must be exactly the call", (_name, text) => {
    expect(mine({ "v3:test": text }).length).toBe(1);
  });

  it("is silent on a script whose name does not start with `v3:`, whatever it calls", () => {
    expect(mine({ quiet: "node tools/quiet/src/cli.ts", build: "npx vitest run", "xv3:test": "x", "V3:test": "y", v3test: "z" })).toEqual([]);
  });

  it("is silent when there is no root package.json in the snapshot", () => {
    expect(checkAll(withoutFile(greenSnapshot(), "package.json")).filter((f) => f.check === "v3-script-direct")).toEqual([]);
  });

  it("is silent when the root package.json has no scripts", () => {
    expect(mine(undefined)).toEqual([]);
  });
});
