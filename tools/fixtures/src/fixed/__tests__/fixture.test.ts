import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cases, planted, runCases, toy } from "./fixture.ts";
import type { Decision, Port } from "./toy.ts";
import { makeToy, resolveOtherRole, resolveRole } from "./toy.ts";

const passes = (port: Port, list = cases) => runCases(port, list).map((result) => result.pass);

/** A value that differs from `v`, of the same kind. */
const other = (v: unknown): unknown =>
  typeof v === "string" ? (v === "x" ? "y" : "x") : typeof v === "number" ? v + 1 : typeof v === "boolean" ? !v : "x";

/** Every copy of `v` with one leaf value changed. */
const variants = (v: unknown): unknown[] =>
  v === null || typeof v !== "object"
    ? [other(v)]
    : Object.entries(v).flatMap(([key, child]) => variants(child).map((changed) => ({ ...v, [key]: changed })));

describe("the fixed cases", () => {
  it("are two, with different expected values, and both pass on the toy", () => {
    expect(cases).toHaveLength(2);
    expect(cases[0]?.expected).not.toEqual(cases[1]?.expected);
    expect(passes(toy)).toEqual([true, true]);
  });

  it("report the id of each case, in order", () => {
    expect(runCases(toy, cases).map((result) => result.id)).toEqual(["member-reaches-limit", "member-goes-past-limit"]);
  });

  it("have a red case when the front stage resolves each role to the other", () => {
    expect(passes(planted)).toEqual([false, false]);
  });

  it.each([0, 1])("turn case %i red, and only that case, when one value of its expected answer changes", (index) => {
    const changes = variants(cases[index]?.expected);
    expect(changes).toHaveLength(4);
    for (const expected of changes) {
      const edited = cases.map((fixed, at) => (at === index ? { ...fixed, expected } : fixed));
      expect(passes(toy, edited)).toEqual([index !== 0, index !== 1]);
    }
  });

  it("are red when the answer has a field the expected answer lacks, or lacks one it has", () => {
    const extra: Port = { decide: (...args) => ({ ...toy.decide(...args), note: "x" }) as Decision };
    const missing: Port = { decide: (...args) => ({ ...toy.decide(...args), remaining: undefined }) as unknown as Decision };
    expect(passes(extra)).toEqual([false, false]);
    expect(passes(missing)).toEqual([false, false]);
  });
});

describe("the runner", () => {
  it("calls the port it is given, once per case, with the spec, the world and the request of that case", () => {
    const calls: unknown[][] = [];
    const spy: Port = { decide: (...args) => (calls.push(args), toy.decide(...args)) };
    expect(passes(spy)).toEqual([true, true]);
    expect(calls).toEqual(cases.map((fixed) => [fixed.spec, fixed.world, fixed.request]));
  });

  it("runs nothing for no cases", () => {
    expect(runCases(toy, [])).toEqual([]);
  });
});

describe("the toy", () => {
  it("allows up to the limit of the role and denies past it", () => {
    const [spec] = cases.map((fixed) => fixed.spec);
    if (spec === undefined) throw new Error("no case");
    expect(toy.decide(spec, { held: 0 }, { role: "staff", count: 10 })).toMatchObject({ result: "allow", remaining: 0 });
    expect(toy.decide(spec, { held: 0 }, { role: "staff", count: 11 })).toMatchObject({ result: "deny", remaining: 10 });
    expect(makeToy(resolveOtherRole).decide(spec, { held: 0 }, { role: "member", count: 4 })).toMatchObject({ result: "allow" });
  });

  it("stops on a role that the spec does not name", () => {
    const [spec] = cases.map((fixed) => fixed.spec);
    if (spec === undefined) throw new Error("no case");
    expect(() => resolveRole(spec, "guest")).toThrow("no role named guest");
    expect(() => resolveOtherRole({ ...spec, roles: [spec.roles[0], spec.roles[0]] }, "member")).toThrow("no role other than member");
  });
});

describe("the files of the fixture", () => {
  const here = new URL("./", import.meta.url);
  const sources = readdirSync(here).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"));

  it("do not name the compiler, the packages, the conformance tree, a generated list, or a way to read a file", () => {
    expect(sources.sort()).toEqual(["fixture.ts", "runner.ts", "toy.ts"]);
    for (const name of sources) {
      const text = readFileSync(new URL(name, here), "utf8");
      expect(text, name).not.toMatch(/compiler|packages|conformance|generated|oracle|"node:fs"|node:fs\/promises|readFile|require\(|import\(/);
    }
  });
});
