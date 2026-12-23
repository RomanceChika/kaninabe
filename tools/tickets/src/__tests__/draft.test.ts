import { describe, expect, it } from "vitest";
import { briefItem, briefTitle } from "../brief.ts";
import { draftOf, labelsOf } from "../draft.ts";
import { BASE, brief, SOURCE, unit } from "./support.ts";

const permalink = (id: string): string => `https://github.com/owner/name/blob/${BASE}/docs/handoffs/${id}.md`;

describe("the draft of an issue", () => {
  it("takes title, body, labels and milestone from the row and its brief", () => {
    const d = draftOf(unit("A", { deps: ["X", "Y"], stage: 2, place: "tools/x" }), brief("A"), SOURCE);
    expect(d.title).toBe("A: the sentence of A");
    expect(d.body).toBe(`Depends-on: X, Y\n\nBrief: ${permalink("A")}\n\n## Goal\n\n- the goal of A\n\n## Done when\n\n1. the proof of A\n`);
    expect(d.labels).toEqual(["unit:A", "module:tools/x"]);
    expect(d.milestone).toBe("stage 2");
  });

  it("reads the items by the word of the heading, whatever its number", () => {
    const d = draftOf(unit("A"), brief("A", "Goal", "8. Done when"), SOURCE);
    expect(d.body).toContain("## Goal\n\n- the goal of A");
    expect(d.body).toContain("## Done when\n\n1. the proof of A");
  });

  it("writes (見出しなし) for an item whose heading the brief does not have, and makes no content", () => {
    const d = draftOf(unit("A"), "# Brief A: t\n\n## 1. Goals\n\nnot a Goal heading\n\n## 5. Done\n\nnot either\n", SOURCE);
    expect(d.body).toBe(`Depends-on: (なし)\n\nBrief: ${permalink("A")}\n\n## Goal\n\n(見出しなし)\n\n## Done when\n\n(見出しなし)\n`);
    expect(d.body).not.toContain("(brief なし)");
  });

  it("writes only the depends-on and (brief なし) for a row without a brief file, with no link, and the unit id alone for a title", () => {
    const d = draftOf(unit("A", { deps: ["X"] }), undefined, SOURCE);
    expect(d.body).toBe("Depends-on: X\n\n(brief なし)\n");
    expect(d.body).not.toContain("github.com");
    expect(d.title).toBe("A");
  });

  it("uses the unit id alone for a title when the brief has no title line, or an empty one", () => {
    expect(draftOf(unit("A"), "## 1. Goal\n\nx\n", SOURCE).title).toBe("A");
    expect(draftOf(unit("A"), "# Brief A: \n", SOURCE).title).toBe("A");
    expect(draftOf(unit("A"), "# Brief B: other\n", SOURCE).title).toBe("A");
  });

  it("makes the link from the repository and the base given, not from a branch", () => {
    const d = draftOf(unit("A"), brief("A"), { repo: "o/n", base: "f".repeat(40) });
    expect(d.body).toContain(`https://github.com/o/n/blob/${"f".repeat(40)}/docs/handoffs/A.md`);
    expect(d.body).not.toMatch(/blob\/(main|dev)\//);
  });

  it("gives one module: label for each place of a row, spelled as the table spells it", () => {
    expect(labelsOf(unit("A", { place: "cli/main + bin" }))).toEqual(["unit:A", "module:cli/main", "module:bin"]);
    expect(labelsOf(unit("B", { place: "ui (v3.1 package)" }))).toEqual(["unit:B", "module:ui (v3.1 package)"]);
  });
});

describe("the parts of a brief", () => {
  it("stops an item at the next heading of the same level, and keeps lower headings in it", () => {
    expect(briefItem("## 1. Goal\n\ntext\n\n### sub\n\nmore\n\n## 2. Next\n\nno\n", "Goal")).toBe("text\n\n### sub\n\nmore");
  });

  it("reads the item to the end of the file when it is last, and is empty for an empty item", () => {
    expect(briefItem("## Goal\n\nlast\n", "Goal")).toBe("last");
    expect(briefItem("## Goal\n## Next\n", "Goal")).toBe("");
  });

  it("does not take a heading that only contains the word", () => {
    expect(briefItem("## 1. Goal and more\n\nx\n", "Goal")).toBeUndefined();
    expect(briefTitle("# Brief A: x", "A")).toBe("x");
  });
});
