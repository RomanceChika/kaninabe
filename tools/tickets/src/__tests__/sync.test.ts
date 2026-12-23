import { describe, expect, it } from "vitest";
import type { Listing } from "../ports.ts";
import type { Row } from "../rows.ts";
import { sync } from "../sync.ts";
import type { Mode } from "../sync.ts";
import { briefFile, fake, issue, listed, SOURCE, TABLE_FILE, tableText, treeOf, unit } from "./support.ts";
import type { FakeFiles, Options } from "./support.ts";

const run = async (rows: Row[], briefs: string[], rest: Partial<Options> = {}, mode: Mode = "dry-run", stage = 0) => {
  const f = fake({ files: treeOf(rows, briefs), ...rest });
  const code = await sync(f.ports, { stage, mode, source: SOURCE });
  return { code, f };
};

const FORBIDDEN = "FORBIDDEN-WORD-X";
const match = (text: string): "pass" | "match" => (text.includes(FORBIDDEN) ? "match" : "pass");

/** The lines of the output that name a unit by its id as a word. */
const naming = (out: readonly string[], id: string): string[] => out.filter((line) => new RegExp(`(^|[ :])${id}([ :#]|$)`).test(line));

/** A brief of B that matches the scan only in the title, or only in the body. */
const BRIEFS: Record<"title" | "body", string> = { title: `# Brief B: ${FORBIDDEN}\n`, body: `# Brief B: ok\n\n## 1. Goal\n\n${FORBIDDEN}\n` };

describe("tickets sync: which rows get an issue", () => {
  it("plans one creation for each row at or before the stage, and sends nothing in a dry run", async () => {
    const r = await run([unit("A"), unit("B")], ["A", "B"]);
    expect(r.code).toBe(0);
    expect(r.f.out.filter((l) => l.startsWith("plan create "))).toHaveLength(2);
    expect(r.f.created).toEqual([]);
    expect(r.f.updated).toEqual([]);
  });

  it("sends one creation for each row in the send mode, with title, body, labels and milestone of the draft", async () => {
    const r = await run([unit("A", { stage: 1, place: "p + q" })], ["A"], {}, "send", 1);
    expect(r.f.created).toHaveLength(1);
    expect(r.f.created[0]).toMatchObject({ title: "A: the sentence of A", labels: ["unit:A", "module:p", "module:q"], milestone: "stage 1" });
    expect(r.f.created[0]?.body).toContain("## Done when");
  });

  it("makes an issue for a row without a brief, whose body is the depends-on and (brief なし) only", async () => {
    const r = await run([unit("A", { deps: ["X"] })], []);
    expect(r.code).toBe(0);
    expect(r.f.out).toContain("plan create A title: A");
    const sent = await run([unit("A", { deps: ["X"] })], [], {}, "send");
    expect(sent.f.created[0]?.body).toBe("Depends-on: X\n\n(brief なし)\n");
  });

  it("makes no issue for a row after the stage even if it has a brief, nor for a row of the product or a row with a host, and counts the later ones", async () => {
    const rows = [unit("A"), unit("L", { stage: 1 }), unit("P", { place: "the product" }), unit("H", { host: "A" })];
    const r = await run(rows, ["A", "L", "P", "H"], {}, "send");
    expect(r.f.created.map((d) => d.labels[0])).toEqual(["unit:A"]);
    expect(r.f.out).toContain("対象外(後の stage) 1");
    expect(r.f.out.some((l) => l.includes("対象外(product)"))).toBe(false);
  });

  it("looks at more rows for a larger --stage over the same table and files", async () => {
    const rows = [unit("A"), unit("L", { stage: 1 })];
    const at0 = await run(rows, ["A", "L"], {}, "send", 0);
    const at1 = await run(rows, ["A", "L"], {}, "send", 1);
    expect(at0.f.created).toHaveLength(1);
    expect(at1.f.created).toHaveLength(2);
    expect(at1.f.out).toContain("対象外(後の stage) 0");
  });

  it("says the count of later rows in a dry run too", async () => {
    const r = await run([unit("A"), unit("L", { stage: 3 })], [], {});
    expect(r.f.out).toContain("対象外(後の stage) 1");
  });
});

describe("tickets sync: the issues that are already there", () => {
  const rows = [unit("A")];

  it("updates the one open issue of a row, and creates none", async () => {
    const r = await run(rows, ["A"], { listing: listed(issue(7, "open", "unit:A")) }, "send");
    expect(r.f.created).toEqual([]);
    expect(r.f.updated).toHaveLength(1);
    expect(r.f.updated[0]?.number).toBe(7);
    expect((await run(rows, ["A"], { listing: listed(issue(7, "open", "unit:A")) })).f.out).toContain("plan update A #7 title: A: the sentence of A");
  });

  it("sends nothing at all for a row whose only issue is closed (no reopening, no creation, no update)", async () => {
    const r = await run(rows, ["A"], { listing: listed(issue(7, "closed", "unit:A")) }, "send");
    expect(r.code).toBe(0);
    expect(r.f.created).toEqual([]);
    expect(r.f.updated).toEqual([]);
    expect(r.f.scanned).toEqual([]);
    expect(r.f.out).toContain("skip A: #7 is closed");
  });

  it.each([
    { name: "two open", issues: [issue(1, "open", "unit:A"), issue(2, "open", "unit:A")] },
    { name: "an open and a closed", issues: [issue(1, "open", "unit:A"), issue(2, "closed", "unit:A")] },
    { name: "two closed", issues: [issue(1, "closed", "unit:A"), issue(2, "closed", "unit:A")] },
  ])("sends no creation and no update for a row with $name issues, names the row, and ends red (1)", async ({ issues }) => {
    const r = await run(rows, ["A"], { listing: listed(...issues) }, "send");
    expect(r.code).toBe(1);
    expect(r.f.created).toEqual([]);
    expect(r.f.updated).toEqual([]);
    expect(r.f.out.some((l) => l.startsWith("issue-duplicate A: #1 #2"))).toBe(true);
  });

  it("does not make a second issue when it runs again over the issues the first run made", async () => {
    const files = treeOf([unit("A"), unit("B")], ["A", "B"]);
    const first = fake({ files });
    await sync(first.ports, { stage: 0, mode: "send", source: SOURCE });
    expect(first.created).toHaveLength(2);
    const now: Listing = listed(...first.created.map((d, i) => issue(i + 1, "open", ...d.labels)));
    const second = fake({ files, listing: now });
    expect(await sync(second.ports, { stage: 0, mode: "send", source: SOURCE })).toBe(0);
    expect(second.created).toEqual([]);
    expect(second.updated.map((u) => u.number)).toEqual([1, 2]);
    expect(second.updated.map((u) => u.draft)).toEqual(first.created);
  });

  it("sends the same title, body, labels and milestone for an update as for a creation of the same row", async () => {
    const row = unit("A", { stage: 1, place: "p + q", deps: ["X"] });
    const created = await run([row], ["A"], {}, "send", 1);
    const updated = await run([row], ["A"], { listing: listed(issue(7, "open", "unit:A")) }, "send", 1);
    expect(updated.f.updated[0]?.draft).toMatchObject({ title: "A: the sentence of A", labels: ["unit:A", "module:p", "module:q"], milestone: "stage 1" });
    expect(updated.f.updated[0]?.draft.body).toContain("Depends-on: X");
    expect(updated.f.updated[0]?.draft.body).toContain("## Done when");
    expect(updated.f.updated[0]?.draft).toEqual(created.f.created[0]);
  });

  it("goes on with the other rows after a row that is red", async () => {
    const r = await run([unit("A"), unit("B")], ["A", "B"], { listing: listed(issue(1, "open", "unit:A"), issue(2, "open", "unit:A")) }, "send");
    expect(r.f.created.map((d) => d.labels[0])).toEqual(["unit:B"]);
    expect(r.code).toBe(1);
  });
});

describe("tickets sync: the scan of words", () => {
  const rows = [unit("A"), unit("B"), unit("C")];

  it("passes the title and the body to the scan, one after the other", async () => {
    const r = await run([unit("A")], ["A"], {});
    expect(r.f.scanned).toHaveLength(2);
    expect(r.f.scanned[0]).toBe("A: the sentence of A");
    expect(r.f.scanned[1]).toContain("## Goal");
  });

  it.each([
    { name: "the title", files: (): FakeFiles => ({ ...treeOf(rows, ["A", "C"]), [briefFile("B")]: `# Brief B: ${FORBIDDEN}\n` }) },
    { name: "the body", files: (): FakeFiles => ({ ...treeOf(rows, ["A", "C"]), [briefFile("B")]: `# Brief B: ok\n\n## 1. Goal\n\n${FORBIDDEN}\n` }) },
  ])("sends nothing for a row that matches in $name, goes on with the rows after it, and exits 2 without the matched text", async ({ files }) => {
    const f = fake({ files: files(), scan: match });
    const code = await sync(f.ports, { stage: 0, mode: "send", source: SOURCE });
    expect(code).toBe(2);
    expect(f.created.map((d) => d.labels[0])).toEqual(["unit:A", "unit:C"]);
    expect(f.out).toContain("scan-match B");
    expect(f.out.join("\n")).not.toContain(FORBIDDEN);
    expect(f.err.join("\n")).not.toContain(FORBIDDEN);
  });

  it.each([{ where: "title" as const }, { where: "body" as const }])("names only the id of a row that matches in the $where, in the send mode and in the dry run, and no line plans or sends it", async ({ where }) => {
    for (const mode of ["send", "dry-run"] as const) {
      const f = fake({ files: { ...treeOf(rows, ["A", "C"]), [briefFile("B")]: BRIEFS[where] }, scan: match });
      expect(await sync(f.ports, { stage: 0, mode, source: SOURCE }), mode).toBe(2);
      expect(naming(f.out, "B"), mode).toEqual(["scan-match B"]);
      expect(f.out.join("\n")).not.toContain(FORBIDDEN);
    }
  });

  it("sends no update for a row with one open issue that matches the scan, and the others go on (exit 2)", async () => {
    const files = { ...treeOf(rows, ["A", "C"]), [briefFile("B")]: BRIEFS.body };
    const f = fake({ files, scan: match, listing: listed(issue(5, "open", "unit:B"), issue(6, "open", "unit:A")) });
    expect(await sync(f.ports, { stage: 0, mode: "send", source: SOURCE })).toBe(2);
    expect(f.updated.map((u) => u.number)).toEqual([6]);
    expect(f.created.map((d) => d.labels[0])).toEqual(["unit:C"]);
    expect(naming(f.out, "B")).toEqual(["scan-match B"]);
  });

  it("sends no update for a row with one open issue when the scan fails, and the others go on (exit 2)", async () => {
    const f = fake({ files: treeOf(rows, ["A", "B", "C"]), scan: (text) => (text.includes("sentence of B") ? "failed" : "pass"), listing: listed(issue(5, "open", "unit:B")) });
    expect(await sync(f.ports, { stage: 0, mode: "send", source: SOURCE })).toBe(2);
    expect(f.updated).toEqual([]);
    expect(f.created.map((d) => d.labels[0])).toEqual(["unit:A", "unit:C"]);
    expect(naming(f.out, "B")).toEqual(["scan-failed B"]);
  });

  it("is green (and sends) for the same rows when nothing matches", async () => {
    const r = await run(rows, ["A", "B", "C"], { scan: match }, "send");
    expect(r.code).toBe(0);
    expect(r.f.created).toHaveLength(3);
  });

  it("does not turn a failed scan into a pass: nothing is sent for that row, the others go on, and it exits 2", async () => {
    const f = fake({ files: treeOf(rows, ["A", "B", "C"]), scan: (text) => (text.includes("sentence of B") ? "failed" : "pass") });
    expect(await sync(f.ports, { stage: 0, mode: "send", source: SOURCE })).toBe(2);
    expect(f.created.map((d) => d.labels[0])).toEqual(["unit:A", "unit:C"]);
    expect(f.out).toContain("scan-failed B");
  });

  it("exits 2 (not 1) when a row has two issues and another row matches the scan in the same run", async () => {
    const files = { ...treeOf(rows, ["A", "C"]), [briefFile("B")]: `# Brief B: ${FORBIDDEN}\n` };
    const f = fake({ files, scan: match, listing: listed(issue(1, "open", "unit:A"), issue(2, "open", "unit:A")) });
    expect(await sync(f.ports, { stage: 0, mode: "send", source: SOURCE })).toBe(2);
    expect(f.out.some((l) => l.startsWith("issue-duplicate A"))).toBe(true);
    expect(f.out).toContain("scan-match B");
  });

  it("exits 2 when a row matches the scan and a later row has two issues (the other order)", async () => {
    const files = { ...treeOf(rows, ["B", "C"]), [briefFile("A")]: `# Brief A: ${FORBIDDEN}\n` };
    const f = fake({ files, scan: match, listing: listed(issue(1, "open", "unit:B"), issue(2, "open", "unit:B")) });
    expect(await sync(f.ports, { stage: 0, mode: "send", source: SOURCE })).toBe(2);
    expect(f.out).toContain("scan-match A");
    expect(f.out.some((l) => l.startsWith("issue-duplicate B"))).toBe(true);
    expect(f.created.map((d) => d.labels[0])).toEqual(["unit:C"]);
  });
});

describe("tickets sync: what stops the run (2)", () => {
  it.each([{ status: "unauthenticated" as const }, { status: "failed" as const }])("exits 2 and sends nothing when the issues cannot be read: $status", async (listing) => {
    const r = await run([unit("A")], ["A"], { listing }, "send");
    expect(r.code).toBe(2);
    expect(r.f.created).toEqual([]);
    expect(r.f.scanned).toEqual([]);
  });

  it("exits 2 for a brief that is there and cannot be read, and does not plan it as a row without a brief", async () => {
    const files = { ...treeOf([unit("A"), unit("B")], ["B"]), [briefFile("A")]: "unreadable" as const };
    const f = fake({ files });
    expect(await sync(f.ports, { stage: 0, mode: "send", source: SOURCE })).toBe(2);
    expect(f.out).toContain("brief-unreadable A");
    expect(f.created.map((d) => d.labels[0])).toEqual(["unit:B"]);
    expect(f.created.map((d) => d.body).join("\n")).not.toContain("(brief なし)");
  });

  it("exits 2 for a brief that cannot be read in a dry run too, and plans nothing for that row", async () => {
    const files = { ...treeOf([unit("A"), unit("B")], ["B"]), [briefFile("A")]: "unreadable" as const };
    const f = fake({ files });
    expect(await sync(f.ports, { stage: 0, mode: "dry-run", source: SOURCE })).toBe(2);
    expect(f.out).toContain("brief-unreadable A");
    expect(f.out.some((l) => l.startsWith("plan create A"))).toBe(false);
    expect(f.out.some((l) => l.startsWith("plan create B"))).toBe(true);
  });

  it("names the duplicate issues of a row whose brief cannot be read too, and still exits 2 with nothing sent", async () => {
    const files = { ...treeOf([unit("A")], []), [briefFile("A")]: "unreadable" as const };
    const f = fake({ files, listing: listed(issue(1, "open", "unit:A"), issue(2, "open", "unit:A")) });
    expect(await sync(f.ports, { stage: 0, mode: "send", source: SOURCE })).toBe(2);
    expect(f.out).toContain("brief-unreadable A");
    expect(f.out.some((l) => l.startsWith("issue-duplicate A: #1 #2"))).toBe(true);
    expect(f.created).toEqual([]);
    expect(f.updated).toEqual([]);
  });

  it("reads a brief that is not there as a row without a brief (green)", async () => {
    const f = fake({ files: treeOf([unit("A")]) });
    expect(await sync(f.ports, { stage: 0, mode: "send", source: SOURCE })).toBe(0);
    expect(f.reads).toContain(briefFile("A"));
    expect(f.created[0]?.body).toContain("(brief なし)");
  });

  it.each([{ send: "failed" as const }, { send: "unauthenticated" as const }])("exits 2 when a creation answers $send, and goes on with the other rows", async ({ send }) => {
    const r = await run([unit("A"), unit("B")], ["A", "B"], { create: send }, "send");
    expect(r.code).toBe(2);
    expect(r.f.created).toHaveLength(2);
    expect(r.f.out).toContain(`send-failed A: ${send}`);
  });

  it("exits 2 when an update fails", async () => {
    const r = await run([unit("A")], ["A"], { listing: listed(issue(3, "open", "unit:A")), update: "failed" }, "send");
    expect(r.code).toBe(2);
    expect(r.f.updated).toHaveLength(1);
  });

  it.each([
    { name: "missing", files: {} },
    { name: "unreadable", files: { [TABLE_FILE]: "unreadable" as const } },
    { name: "not JSON", files: { [TABLE_FILE]: "[" } },
    { name: "of a wrong shape", files: { [TABLE_FILE]: tableText({ ...unit("A"), deps: "A" as never }) } },
  ])("exits 2 for a table that is $name", async ({ files }) => {
    const f = fake({ files });
    expect(await sync(f.ports, { stage: 0, mode: "send", source: SOURCE })).toBe(2);
    expect(f.created).toEqual([]);
    expect(f.err).toHaveLength(1);
  });
});
