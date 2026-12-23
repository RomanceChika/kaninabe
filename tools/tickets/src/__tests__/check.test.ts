import { describe, expect, it } from "vitest";
import { check } from "../check.ts";
import type { Listing } from "../ports.ts";
import { fake, issue, listed, TABLE_FILE, tableText, treeOf, unit } from "./support.ts";

const run = async (rows: ReturnType<typeof unit>[], listing: Listing, stage = 0) => {
  const f = fake({ files: treeOf(rows), listing });
  const code = await check(f.ports, { stage });
  return { code, out: f.out, err: f.err, f };
};

describe("tickets check: a row that is looked at has exactly one issue", () => {
  it("is green when each row has one issue", async () => {
    const r = await run([unit("A"), unit("B")], listed(issue(1, "open", "unit:A"), issue(2, "open", "unit:B")));
    expect(r.code).toBe(0);
    expect(r.out.filter((l) => l.startsWith("issue-"))).toEqual([]);
  });

  it("is red when a row has no issue (the same input with the issue is green)", async () => {
    const red = await run([unit("A"), unit("B")], listed(issue(1, "open", "unit:A")));
    expect(red.code).toBe(1);
    expect(red.out).toContain("issue-missing B: no issue with the label unit:B");
    expect(red.out.filter((l) => l.startsWith("issue-"))).toHaveLength(1);
  });

  it("looks for the label unit:A and nothing else (an issue with only a module: label, or a label that only looks like it, is no issue of the row)", async () => {
    const r = await run([unit("A")], listed(issue(1, "open", "module:tools/x"), issue(2, "open", "A", "units:A", "unit-A")));
    expect(r.code).toBe(1);
    expect(r.out).toContain("issue-missing A: no issue with the label unit:A");
  });

  it("counts a closed issue as an issue: one closed issue is green, and an open and a closed one are two", async () => {
    expect((await run([unit("A")], listed(issue(1, "closed", "unit:A")))).code).toBe(0);
    const two = await run([unit("A")], listed(issue(1, "closed", "unit:A"), issue(2, "open", "unit:A")));
    expect(two.code).toBe(1);
    expect(two.out).toContain("issue-duplicate A: #1 #2");
  });

  it("is red for two open issues, and green for the same input with one of them", async () => {
    expect((await run([unit("A")], listed(issue(1, "open", "unit:A")))).code).toBe(0);
    const two = await run([unit("A")], listed(issue(1, "open", "unit:A"), issue(2, "open", "unit:A", "module:tools/x")));
    expect(two.code).toBe(1);
    expect(two.out).toContain("issue-duplicate A: #1 #2");
  });

  it("is red for an issue with a unit: label whose unit has no row, and green for the same issue once the row exists", async () => {
    const red = await run([unit("A")], listed(issue(1, "open", "unit:A"), issue(9, "closed", "unit:Z")));
    expect(red.code).toBe(1);
    expect(red.out).toContain("issue-orphan Z: #9 has no row in the table");
    expect((await run([unit("A"), unit("Z", { host: "A" })], listed(issue(1, "open", "unit:A"), issue(9, "closed", "unit:Z")))).code).toBe(0);
  });

  it("does not call an issue an orphan when its unit has a row of the product or a row after the stage", async () => {
    const rows = [unit("A"), unit("P", { place: "the product" }), unit("L", { stage: 1 })];
    const r = await run(rows, listed(issue(1, "open", "unit:A"), issue(2, "open", "unit:P"), issue(3, "closed", "unit:L")));
    expect(r.code).toBe(0);
    expect(r.out.filter((l) => l.startsWith("issue-"))).toEqual([]);
  });

  it("does not look at a row with a host, a row of the product, or a row after the stage", async () => {
    const rows = [unit("A"), unit("H", { host: "A" }), unit("P", { place: "the product (x)" }), unit("L", { stage: 1 })];
    const r = await run(rows, listed(issue(1, "open", "unit:A")));
    expect(r.code).toBe(0);
    expect(r.out).toContain("対象外(後の stage) 1");
    expect(r.out).toContain("対象外(product) 1 P");
  });

  it("looks at a different set of rows for a different --stage over the same table", async () => {
    const rows = [unit("A"), unit("L", { stage: 1 })];
    const only = listed(issue(1, "open", "unit:A"));
    expect((await run(rows, only, 0)).code).toBe(0);
    const later = await run(rows, only, 1);
    expect(later.code).toBe(1);
    expect(later.out).toContain("issue-missing L: no issue with the label unit:L");
    expect(later.out).toContain("対象外(後の stage) 0");
  });

  it("names the rows of the product by count and id, and says 0 when there is none", async () => {
    const rows = [unit("A"), unit("P1", { place: "the product" }), unit("P2", { place: "the product repo", stage: 3 })];
    const r = await run(rows, listed(issue(1, "open", "unit:A")));
    expect(r.out).toContain("対象外(product) 2 P1 P2");
    expect(r.out).toContain("対象外(後の stage) 0");
    const none = await run([unit("A")], listed(issue(1, "open", "unit:A")));
    expect(none.out).toContain("対象外(product) 0");
  });
});

describe("tickets check: what stops the run (2)", () => {
  it.each([{ status: "unauthenticated" as const }, { status: "failed" as const }])("exits 2 when the issues cannot be read: $status, and does not call it red", async (listing) => {
    const r = await run([unit("A")], listing);
    expect(r.code).toBe(2);
    expect(r.out).toEqual([]);
    expect(r.err).toHaveLength(1);
  });

  it.each([
    { name: "missing", files: {} },
    { name: "unreadable", files: { [TABLE_FILE]: "unreadable" as const } },
    { name: "not JSON", files: { [TABLE_FILE]: "{ this is not json SECRETISH" } },
    { name: "of a wrong shape", files: { [TABLE_FILE]: JSON.stringify({ units: "SECRETISH" }) } },
    { name: "a row of a wrong shape", files: { [TABLE_FILE]: tableText({ ...unit("A"), stage: -1 }) } },
  ])("exits 2 for a table that is $name, without a piece of the file in the message", async ({ files }) => {
    const f = fake({ files });
    expect(await check(f.ports, { stage: 0 })).toBe(2);
    expect(f.out).toEqual([]);
    expect(f.err.join("\n")).not.toContain("SECRETISH");
  });
});
