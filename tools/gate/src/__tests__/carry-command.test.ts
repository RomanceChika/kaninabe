import { describe, expect, it } from "vitest";
import { main } from "../main.ts";
import { baseFiles, fake } from "./support.ts";

// `gate carry` through main with a fake interface (brief GT-1, item 8.1): what it does when the input or the list cannot be used.
const BASE = { paths: [], bookSections: [], changedLines: 1, reviewerLines: 2 };
const run = (files: Record<string, string>): { code: number; out: string[] } => {
  const f = fake(files);
  return { code: main(["carry", "in.json"], f.io), out: f.out };
};

describe("gate carry through main (brief GT-1)", () => {
  it("is green on a PR of another kind, whatever the list of the base is", () => {
    const input = JSON.stringify({ ...BASE, kind: "stopper" });
    expect(run({ ...baseFiles(), "in.json": input })).toEqual({ code: 0, out: ["gate carry: green"] });
    expect(run({ ...baseFiles(), "in.json": input, "tools/gate/fixtures/carry-moves.json": "{" })).toEqual({ code: 0, out: ["gate carry: green"] });
  });

  it("could not run on a carry PR whose input has no carry facts", () => {
    expect(run({ ...baseFiles(), "in.json": JSON.stringify({ ...BASE, kind: "carry" }) })).toEqual({
      code: 2,
      out: ["gate: could not run (the scope input of a carry PR has no carry facts)"],
    });
  });

  it("could not run on a carry PR whose facts lack the files the base already holds", () => {
    const input = JSON.stringify({ ...BASE, kind: "carry", carry: { changes: [], sources: [] } });
    const res = run({ ...baseFiles(), "in.json": input });
    expect(res.code).toBe(2);
    expect(res.out[0]).toMatch(/^gate: could not run \(.*occupied/);
  });

  it("could not run when the list of the base is missing, is not JSON or is not a list", () => {
    const input = JSON.stringify({ ...BASE, kind: "carry", carry: { changes: [], sources: [], occupied: [] } });
    const files = { ...baseFiles(), "in.json": input };
    expect(run(Object.fromEntries(Object.entries(files).filter(([name]) => name !== "tools/gate/fixtures/carry-moves.json"))).out).toEqual(["gate: could not run (tools/gate/fixtures/carry-moves.json is not there)"]);
    expect(run({ ...files, "tools/gate/fixtures/carry-moves.json": "{" }).out).toEqual(["gate: could not run (tools/gate/fixtures/carry-moves.json is not JSON)"]);
    const list = run({ ...files, "tools/gate/fixtures/carry-moves.json": "[]" });
    expect(list.code).toBe(2);
    expect(list.out[0]).toMatch(/^gate: could not run \(\(root\): /);
  });

  it("could not run when the carry facts do not list the paths of the PR", () => {
    const input = JSON.stringify({ ...BASE, kind: "carry", paths: ["a"], carry: { changes: [], sources: [], occupied: [] } });
    expect(run({ ...baseFiles(), "in.json": input })).toEqual({ code: 2, out: ["gate: could not run (the carry facts do not list the paths of the PR)"] });
  });
});
