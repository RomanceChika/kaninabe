import { describe, expect, it } from "vitest";
import { at, noteOf, notes, num, run } from "./support.ts";

const note = noteOf;
const body = (lines: Record<number, string>, length: number): string =>
  Array.from({ length }, (_, i) => (lines[i + 1] === undefined ? "x" : note(lines[i + 1] ?? ""))).join("\n");

const files = {
  "b/SPEC.md": body({ 2: "none-b" }, 3),
  "a/SPEC.md": body({ 10: "none-a10", 9: "none-a9" }, 11),
  "a/t.test.ts": body({ 1: "none-t" }, 2),
};
const reversed = Object.fromEntries(Object.entries(files).reverse());

const playbooks = (bindings: string, docs: Record<string, string>) =>
  run(["playbooks", "b.yaml", "docs"], { "b.yaml": bindings, ...Object.fromEntries(Object.entries(docs).map(([name, text]) => [`docs/${name}`, text])) });
const sorted = (positions: number[]) => positions.every((position, i) => position >= 0 && (i === 0 || (positions[i - 1] ?? 0) < position));

describe("the order of the findings", () => {
  it("is the order of the file, then the line as a number, whatever the order of the files", () => {
    const first = notes(files);
    expect(sorted([at(first, "a/SPEC.md", num(9)), at(first, "a/SPEC.md", num(10)), at(first, "a/t.test.ts", num(1)), at(first, "b/SPEC.md", num(2))])).toBe(true);
    expect(notes(reversed)).toEqual(first);
  });

  it("is the order of the code units of the file name, not of the locale (B.md before a.md)", () => {
    const bindings = 'x:\n  model: "alpha"\n';
    const first = playbooks(bindings, { "a.md": "alpha", "B.md": "alpha" });
    expect(sorted([at(first, "B.md"), at(first, "a.md")])).toBe(true);
    expect(playbooks(bindings, { "B.md": "alpha", "a.md": "alpha" })).toEqual(first);
  });

  it("is the order of the text for two findings of one file and one line", () => {
    const docs = (order: string[]) => Object.fromEntries(order.map((name) => [`${name}.md`, "beta alpha"]));
    const bindings = 'a:\n  model: "beta"\nb:\n  model: "alpha"\n';
    const first = playbooks(bindings, docs(["x", "y"]));
    expect(playbooks(bindings, docs(["y", "x"]))).toEqual(first);
    expect(sorted([at(first, "x.md", "alpha"), at(first, "x.md", "beta"), at(first, "y.md", "alpha"), at(first, "y.md", "beta")])).toBe(true);
  });

  it("does not depend on the order of the module tree either", () => {
    const tree = { "tree/a/SPEC.md": "- DG-001: x\n", "tree/b/SPEC.md": "- DG-002: x\n" };
    const from = (dirs: string[]) => run(["m.json", "tree"], { "m.json": JSON.stringify({ modules: dirs.map((dir) => ({ name: dir, dir })) }), ...tree });
    expect(from(["b", "a"])).toEqual(from(["a", "b"]));
    expect(from(["a", "b"]).findings).toHaveLength(4);
  });
});
