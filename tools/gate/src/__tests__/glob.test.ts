import { describe, expect, it } from "vitest";
import { globMatches, isTestPath } from "../glob.ts";

describe("globMatches (brief S0-2a, 4.2)", () => {
  it.each([
    ["tools/**", "tools/gate/src/main.ts", true],
    ["tools/**", "tools", false],
    ["tools/**", "toolsx/a.ts", false],
    ["tools/**", "xtools/a.ts", false],
    ["tools/gate/**/fixtures/**", "tools/gate/fixtures/a/input.json", true],
    ["tools/gate/**/fixtures/**", "tools/gate/results/fixtures/a.json", true],
    ["tools/gate/**/fixtures/**", "tools/gate/fixtures", false],
    ["tools/*/fixtures/**", "tools/gate/fixtures/a.json", true],
    ["tools/*/fixtures/**", "tools/gate/results/fixtures/a.json", false],
    ["package.json", "package.json", true],
    ["package.json", "sub/package.json", false],
    ["compiler/package.json", "compiler/package.json", true],
    ["*.json", "package.json", true],
    ["*.json", "a/package.json", false],
    ["a.b/**", "a.b/c", true],
    ["a.b/**", "aXb/c", false],
  ])("%s on %s is %s", (glob, path, expected) => {
    expect(globMatches(glob, path)).toBe(expected);
  });
});

describe("isTestPath (any tree)", () => {
  it.each([
    ["legacy/spec-tools/lib/__tests__/a.ts", true],
    ["framework/runtime/src/x.test.ts", true],
    ["legacy/x/a.spec.mjs", true],
    ["tests/basis-paths/classify-paths.test.mjs", true],
    ["legacy/spec-tools/lib/a.ts", false],
    ["legacy/spec-tools/lib/test.ts", false],
    ["legacy/spec-tools/lib/a.testing.ts", false],
  ])("%s is %s", (path, expected) => {
    expect(isTestPath(path)).toBe(expected);
  });
});
