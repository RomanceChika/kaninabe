import { describe, expect, it } from "vitest";
import { z } from "zod";
import { readBindings } from "../bindings.ts";
import { readRoot } from "./read-root.ts";

describe("the reader of bindings.yaml (brief S0-2b1, 4.7)", () => {
  it("reads the real file: six roles, the actors, the casts, the services and env_prefix", () => {
    const read = readBindings(readRoot("bindings.yaml"));
    expect(Object.keys(read).sort()).toEqual([
      "actor-astra-cli", "actor-codex", "actor-codex-cloud", "actor-fable", "actor-opus", "actor-sonnet",
      "cast-astra", "cast-astraall", "cast-astraimpl", "cast-astraplan", "cast-astrareview", "cast-default",
      "env_prefix", "identity", "implementer", "owner", "planner", "reviewer-a", "reviewer-b",
      "service-anthropic", "service-openai", "service-openai-cli", "service-openai-cloud", "strategist",
    ]);
    expect(read["env_prefix"]).toBe("KANINABE_");
    expect(read["reviewer-b"]).toEqual({ writes: false });
    const reviewerB = z.record(z.string(), z.string()).parse(read["cast-default"])["reviewer_b"];
    expect(read[`actor-${reviewerB}`]).toMatchObject({ request: "pr-comment" });
  });

  it("reads strings, true, false and lists; a list drops empty items and trims the rest", () => {
    const read = readBindings(['a:', '  s: "x y"', '  t: true', '  f: false', '  l: [one, two ,, three-3 ,]', '  e: []', 'top: "v"', 'list: [a-1]'].join("\n"));
    expect(read).toEqual({ a: { s: "x y", t: true, f: false, l: ["one", "two", "three-3"], e: [] }, top: "v", list: ["a-1"] });
  });

  it("skips empty lines, white-space-only lines and lines that start with #", () => {
    expect(readBindings("# c\n\n   \na: true\n#b: 1\n")).toEqual({ a: true });
  });

  it("closes a block with a top-level value; a nested line after it is refused", () => {
    expect(readBindings('a:\n  x: true\nb: "y"\nc:\n  z: false')).toEqual({ a: { x: true }, b: "y", c: { z: false } });
    expect(() => readBindings('a:\n  x: true\nb: "y"\n  z: true')).toThrow(/line 4/);
  });

  it("keeps keys without a prototype: the names of built-in members of an object are ordinary keys, once", () => {
    const read = readBindings("constructor:\n  constructor: true\n__proto__:\n  __proto__: false\n  valueof: true");
    expect(Object.getPrototypeOf(read)).toBeNull();
    expect(Object.hasOwn(read, "constructor")).toBe(true);
    expect(Object.hasOwn(read, "__proto__")).toBe(true);
    expect(read["constructor"]).toEqual({ constructor: true });
    expect(Object.entries(read["__proto__"] ?? {})).toEqual([["__proto__", false], ["valueof", true]]);
    expect(Object.keys(readBindings("valueof: true\n__proto__: true"))).toEqual(["valueof", "__proto__"]);
  });

  it("refuses a key twice, at the top and in a block, naming the line of the second", () => {
    expect(() => readBindings('a: true\nb: true\na: false')).toThrow(/line 3/);
    expect(() => readBindings('a:\n  x: true\n  x: false')).toThrow(/line 3/);
    expect(() => readBindings('constructor: true\nconstructor: false')).toThrow(/line 2/);
    expect(() => readBindings('a:\n  constructor: true\n  constructor: false')).toThrow(/line 3/);
    expect(() => readBindings('__proto__: true\n__proto__: false')).toThrow(/line 2/);
    expect(() => readBindings('a:\n  __proto__: true\n  __proto__: false')).toThrow(/line 3/);
  });

  it("does not name the key of a duplicate", () => {
    expect(() => readBindings("zzkey: true\nzzkey: false")).toThrow(/^line 2: duplicate key$/);
  });

  it.each([
    ["a tab", 'a:\n\tx: true', /line 2/],
    ["a carriage return", 'a: true\r\nb: true', /line 1/],
    ["a nested line outside a block", '  x: true', /line 1/],
    ["a nested line after a top-level value", 'a: true\n  x: true', /line 2/],
    ["a key with a capital", 'A: true', /line 1/],
    ["a nested key with a digit", 'a:\n  x1: true', /line 2/],
    ["a nested line with three spaces", 'a:\n   x: true', /line 2/],
    ["a single-quoted value", "a: 'x'", /line 1/],
    ["a value with a backslash", 'a: "x\\y"', /line 1/],
    ["a value with a quote inside", 'a: "x"y"', /line 1/],
    ["a bare word", 'a: yes', /line 1/],
    ["a list with a capital", 'a: [A]', /line 1/],
    ["a key with no colon", 'abc', /line 1/],
    ["a colon with a trailing space and no value", 'a: ', /line 1/],
  ])("refuses %s, naming the line number and never the line", (_name, text, line) => {
    const error = (() => {
      try {
        readBindings(text);
      } catch (e) {
        return e instanceof Error ? e : new Error("not an Error");
      }
      return new Error("not refused");
    })();
    expect(error.message).toMatch(line);
    expect(error.message).not.toContain("not refused");
    for (const line of text.split(/\r?\n/)) expect(error.message).not.toContain(line.trim());
  });
});
