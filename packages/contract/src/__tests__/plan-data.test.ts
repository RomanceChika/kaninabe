import { describe, expect, it } from "vitest";
import * as plan from "@kaninabe/contract/plan";

// D-01a, arch/v3/interfaces.md section 4 and 4.1: one regex text per format (CT-102, the contract side only), and every exported value is deeply frozen.

describe("CT-102 formats", () => {
  it("CT-102 has exactly the formats url, email and slug", () => {
    expect(Object.keys(plan.FORMATS).sort()).toStrictEqual(["email", "slug", "url"]);
  });

  it.each(["url", "email", "slug"] as const)("CT-102 has one pattern text for %s, which compiles", (name) => {
    const format = plan.FORMATS[name];
    expect(Object.keys(format)).toStrictEqual(["pattern"]);
    expect(typeof format.pattern).toBe("string");
    expect(() => new RegExp(format.pattern)).not.toThrow();
  });

  it("CT-102 control: a format that also carries a flag is not one pattern text", () => {
    const onlyPattern = (format: object): boolean => Object.keys(format).join() === "pattern";
    expect(onlyPattern(plan.FORMATS.url)).toBe(true);
    expect(onlyPattern({ ...plan.FORMATS.url, flags: "i" })).toBe(false);
  });
});

/** Every object and function that is reachable from the value (own enumerable members; no prototype), with the path that leads to it. */
const reachable = (value: unknown, path: string): [string, object][] => {
  if ((typeof value !== "object" && typeof value !== "function") || value === null) return [];
  return [[path, value], ...Object.entries(value).flatMap(([key, child]) => reachable(child, `${path}.${key}`))];
};

const found = Object.entries(plan).flatMap(([name, value]) => reachable(value, name));

describe("CT-125 exported values", () => {
  it("CT-125 include the nested values that the check below has to reach", () => {
    const paths = found.map(([path]) => path);
    expect(paths).toEqual(
      expect.arrayContaining([
        "REFUSAL_KINDS",
        "REFUSALS.guard.engineReasons",
        "SHAPE_ORDER.transition",
        "STAGE_KIND",
        "FRAMEWORK_DETAIL_WORDS.append_full",
        "DETAIL_WORD_SHAPE",
        "OP_ID_SHAPE",
        "RETRY_HINT",
        "PARAMS",
        "SESSION_SETTINGS",
        "FORMATS.url",
        "refusalKindOfReason",
        "refusalKindOfCode",
        "triggerRefusalPrefix",
        "parseEdgeDetail",
        "parseRetryHint",
        "refusalDetail",
        "readRefusal",
        "FRAMEWORK_TABLE_SURFACE.jobs.columns.payload.default",
        "DEFENSE_FLOOR.csp.script-src.banned",
        "DEFENSE_FLOOR.noStore",
        "DEFENSE_FLOOR.clearSiteData.kinds",
      ]),
    );
  });

  it("CT-125 are all frozen, at every depth", () => {
    expect(found.filter(([, value]) => !Object.isFrozen(value)).map(([path]) => path)).toStrictEqual([]);
  });

  it("CT-125 throw on an attempt to add a member, at every depth", () => {
    for (const [path, value] of found) {
      expect(() => Object.assign(value, { added: 1 }), path).toThrow(TypeError);
    }
  });

  it("CT-125 control: a copy of an exported value is not frozen and takes a new member", () => {
    const copy = structuredClone(plan.REFUSALS);
    expect(Object.isFrozen(copy.guard.engineReasons)).toBe(false);
    expect(() => Object.assign(copy.guard, { added: 1 })).not.toThrow();
  });

  it("CT-125 control: one unfrozen member deep in a frozen value, or an unfrozen function, is found", () => {
    const value = Object.freeze({ a: Object.freeze({ b: {} }), f: () => 1 });
    const unfrozen = reachable(value, "probe").filter(([, member]) => !Object.isFrozen(member));
    expect(unfrozen.map(([path]) => path)).toStrictEqual(["probe.a.b", "probe.f"]);
  });
});
