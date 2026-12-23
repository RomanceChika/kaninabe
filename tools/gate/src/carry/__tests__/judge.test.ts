import { describe, expect, it } from "vitest";
import { readRoot } from "../../../../shared/src/__tests__/read-root.ts";
import type { ScopeInput } from "../../input.ts";
import { carryRuleIds, carryFindings } from "../judge.ts";
import { CARRY_LIST, carryListSchema } from "../list.ts";
import type { CarryList } from "../list.ts";

const object = (n: number): string => n.toString(16).padStart(40, "0");
const FILE = "100644";
const EXEC = "100755";
const ZERO = { mode: "000000", object: object(0) };

/** A made-up list: a tree move (two files at the base), a single-file move, and a move with two parts. */
const LIST: CarryList = carryListSchema.parse({
  rule: "test",
  moves: [
    { id: "M-1", parts: [{ from: "old/tree", to: "new/tree" }] },
    { id: "M-2", parts: [{ from: "old/one.mts", to: "tools/one/one.mts" }] },
    { id: "M-3", parts: [{ from: "old/a", to: "new/a" }, { from: "old/b", to: "new/b" }] },
  ],
});

type Source = { path: string; mode: string; object: string };
type Change = { path: string; status: "A" | "M" | "D" | "T"; mode: string; object: string };
const src = (path: string, n: number, mode = FILE): Source => ({ path, mode, object: object(n) });
const add = (path: string, n: number, mode = FILE): Change => ({ path, status: "A", mode, object: object(n) });

const SOURCES = [src("old/tree/a.ts", 1), src("old/tree/sub/b.ts", 2), src("old/one.mts", 3), src("old/a/x.ts", 4), src("old/b/y.ts", 5), src("unlisted/z.ts", 6)];
const LEGAL = [add("new/tree/a.ts", 1), add("new/tree/sub/b.ts", 2)];

const given = (changes: readonly Change[], over: Partial<ScopeInput> = {}, sources: readonly Source[] = SOURCES, occupied: readonly string[] = []): ScopeInput => ({
  kind: "carry",
  unit: "KR-9",
  paths: changes.map((c) => c.path),
  carry: { changes: [...changes], sources: [...sources], occupied: [...occupied] },
  bookSections: [],
  changedLines: 10,
  reviewerLines: 2,
  sizeClass: "carry",
  released: [],
  ...over,
});
const run = (changes: readonly Change[], over: Partial<ScopeInput> = {}, sources: readonly Source[] = SOURCES, occupied: readonly string[] = []): string[] =>
  carryFindings(given(changes, over, sources, occupied), LIST).map((f) => `${f.rule} ${f.path}`);

interface Case {
  readonly name: string;
  readonly changes: readonly Change[];
  readonly expected: readonly string[];
  readonly sources?: readonly Source[];
  readonly occupied?: readonly string[];
  readonly red?: readonly string[];
  readonly silentFor?: readonly string[];
}

const cases: readonly Case[] = [
  {
    name: "a move whose destination files are all added and equal to their sources passes",
    changes: LEGAL,
    expected: [],
    silentFor: ["carry-path", "carry-source-changed", "carry-edit", "carry-extra", "carry-mixed", "carry-empty", "carry-incomplete", "carry-differs", "carry-source-unreadable"],
  },
  {
    name: "the brief and the record of the unit go beside the move",
    changes: [...LEGAL, add("docs/handoffs/KR-9.md", 90), add("records/KR-9.json", 91)],
    expected: [],
  },
  {
    name: "a single file moves to a single file",
    changes: [add("tools/one/one.mts", 3)],
    expected: [],
  },
  {
    name: "a move of two parts passes when both parts are carried",
    changes: [add("new/a/x.ts", 4), add("new/b/y.ts", 5)],
    expected: [],
  },
  {
    name: "a destination that the base already holds is an edit, though the diff of the PR adds it",
    changes: LEGAL,
    occupied: ["new/tree/a.ts"],
    expected: ["carry-edit new/tree/a.ts"],
    red: ["carry-edit"],
  },
  {
    name: "a path of the base that the diff does not touch is no edit",
    changes: LEGAL,
    occupied: ["new/tree/other.ts", "new/tree/sub/other.ts"],
    expected: [],
  },
  {
    name: "one edited line (another object) in a destination file is named",
    changes: [add("new/tree/a.ts", 1), add("new/tree/sub/b.ts", 99)],
    expected: ["carry-differs new/tree/sub/b.ts"],
    red: ["carry-differs"],
  },
  {
    name: "the same content in another mode is named (the executable bit)",
    changes: [add("new/tree/a.ts", 1, EXEC), add("new/tree/sub/b.ts", 2)],
    expected: ["carry-differs new/tree/a.ts"],
  },
  {
    name: "an empty file for a file that has content is named; an empty file for an empty source passes",
    changes: [add("new/tree/a.ts", 0), add("new/tree/sub/b.ts", 2)],
    expected: ["carry-differs new/tree/a.ts"],
  },
  {
    name: "an empty source file is carried by an empty file",
    changes: [add("new/tree/a.ts", 7), add("new/tree/sub/b.ts", 2)],
    sources: [src("old/tree/a.ts", 7), src("old/tree/sub/b.ts", 2)],
    expected: [],
  },
  {
    name: "a part of the files only: the missing destination is named",
    changes: [add("new/tree/a.ts", 1)],
    expected: ["carry-incomplete new/tree/sub/b.ts"],
    red: ["carry-incomplete"],
  },
  {
    name: "only one part of a move of two parts",
    changes: [add("new/a/x.ts", 4)],
    expected: ["carry-incomplete new/b/y.ts"],
  },
  {
    name: "a file of another name (a rename) is an extra file and its source is not carried",
    changes: [add("new/tree/a.ts", 1), add("new/tree/sub/renamed.ts", 2)],
    expected: ["carry-incomplete new/tree/sub/b.ts", "carry-extra new/tree/sub/renamed.ts"],
    red: ["carry-extra"],
  },
  {
    name: "a destination file that no source has is named",
    changes: [...LEGAL, add("new/tree/new.ts", 8)],
    expected: ["carry-extra new/tree/new.ts"],
  },
  {
    name: "a destination file that already existed at the base and is updated is named, once",
    changes: [add("new/tree/a.ts", 1), { path: "new/tree/sub/b.ts", status: "M", mode: FILE, object: object(2) }],
    expected: ["carry-edit new/tree/sub/b.ts"],
    red: ["carry-edit"],
  },
  {
    name: "a deleted destination file and a changed type are edits",
    changes: [{ path: "new/tree/a.ts", status: "D", ...ZERO }, { path: "new/tree/sub/b.ts", status: "T", mode: "120000", object: object(2) }],
    expected: ["carry-edit new/tree/a.ts", "carry-edit new/tree/sub/b.ts"],
  },
  {
    name: "a source file that is changed or deleted is named: the source stays",
    changes: [...LEGAL, { path: "old/tree/a.ts", status: "M", mode: FILE, object: object(50) }, { path: "old/one.mts", status: "D", ...ZERO }],
    expected: ["carry-source-changed old/tree/a.ts", "carry-source-changed old/one.mts"],
    red: ["carry-source-changed"],
  },
  {
    name: "a path that is not in the list is named, beside a good move",
    changes: [...LEGAL, add("unlisted/z.ts", 6), add("docs/handoffs/KR-8.md", 1), add("records/KR-8.json", 1)],
    expected: ["carry-path unlisted/z.ts", "carry-path docs/handoffs/KR-8.md", "carry-path records/KR-8.json"],
    red: ["carry-path"],
  },
  {
    name: "destination files of two moves are one PR too many",
    changes: [...LEGAL, add("tools/one/one.mts", 3)],
    expected: ["carry-mixed (pr)"],
    red: ["carry-mixed"],
  },
  {
    name: "a PR with only the brief and the record has no move",
    changes: [add("docs/handoffs/KR-9.md", 90), add("records/KR-9.json", 91)],
    expected: ["carry-empty (pr)"],
    red: ["carry-empty"],
  },
  {
    name: "a source that is not at the base cannot be read: the part is named, and nothing is called equal",
    changes: [add("new/tree/a.ts", 1)],
    sources: [src("old/one.mts", 3)],
    expected: ["carry-source-unreadable old/tree"],
    red: ["carry-source-unreadable"],
  },
  {
    name: "a source entry that is a submodule is not a file",
    changes: LEGAL,
    sources: [src("old/tree/a.ts", 1), src("old/tree/sub/b.ts", 2, "160000")],
    expected: ["carry-source-unreadable old/tree/sub/b.ts"],
  },
  {
    name: "a tree whose name only starts like a listed source is not that source",
    changes: [...LEGAL, add("old/treeX/a.ts", 1)],
    expected: ["carry-path old/treeX/a.ts"],
  },
];

describe("gate carry: the judging of a carry PR", () => {
  it.each(cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    expect(run(c.changes, {}, c.sources, c.occupied)).toEqual(c.expected);
  });

  it("has a red case and a silent case for every rule it knows", () => {
    const red = new Set(cases.flatMap((c) => c.red ?? []));
    const silent = new Set(cases.flatMap((c) => c.silentFor ?? []));
    expect([...carryRuleIds].filter((id) => !red.has(id))).toEqual([]);
    expect([...carryRuleIds].filter((id) => !silent.has(id))).toEqual([]);
  });

  it("judges nothing in a PR of another kind", () => {
    expect(run(LEGAL, { kind: "stopper", carry: undefined })).toEqual([]);
  });

  it("stops on a carry PR whose input has no carry facts, or facts that miss a path", () => {
    expect(() => carryFindings(given(LEGAL, { carry: undefined }), LIST)).toThrow("no carry facts");
    expect(() => carryFindings(given(LEGAL, { paths: [...given(LEGAL).paths, "new/tree/more.ts"] }), LIST)).toThrow("do not list the paths");
  });

  it("names the offending path in the message of every finding", () => {
    const [found] = carryFindings(given([add("new/tree/a.ts", 1), add("new/tree/sub/b.ts", 99)]), LIST);
    expect(found?.message).toContain("new/tree/sub/b.ts");
  });
});

describe("the list of carry moves of the repository (R74, KR-1 to KR-6)", () => {
  const list = carryListSchema.parse(JSON.parse(readRoot(CARRY_LIST)));
  const from = (id: string): string[] => (list.moves.find((m) => m.id === id)?.parts ?? []).map((p) => `${p.from} -> ${p.to}`);

  it("has the six moves of the plan, one per unit", () => {
    expect(list.moves.map((m) => m.id)).toEqual(["KR-1", "KR-2", "KR-3", "KR-4", "KR-5", "KR-6"]);
  });

  it("moves each source to the destination that the plan names", () => {
    expect(from("KR-1")).toEqual(["framework/adapters/postgrest/testing/closed-surface.mts -> tools/closed-surface/closed-surface.mts"]);
    expect(from("KR-2")).toEqual(["framework/adapters/postgrest -> packages/adapters/postgrest"]);
    expect(from("KR-3")).toEqual(["framework/adapters/supabase-session -> packages/adapters/supabase-session"]);
    expect(from("KR-4")).toEqual(["framework/runtime/testing/local -> packages/testkit/local", "framework/runtime/testing/pg -> packages/testkit/pg"]);
    expect(from("KR-5")).toEqual([
      "framework/adapters/log-axiom -> packages/adapters/log-axiom",
      "framework/runtime/testing/contract -> packages/testkit/contract",
      "framework/runtime/src/domain/markdown.ts -> packages/runtime/src/domain/markdown.ts",
      "framework/runtime/src/domain/markdown-view.ts -> packages/runtime/src/domain/markdown-view.ts",
    ]);
    expect(from("KR-6")).toEqual(["framework/lint-config -> packages/lint-config"]);
  });

  it("refuses a list that names a move twice, a path with a trailing slash or an unknown key", () => {
    const one = { id: "A", parts: [{ from: "a", to: "b" }] };
    expect(carryListSchema.safeParse({ rule: "r", moves: [one, one] }).success).toBe(false);
    expect(carryListSchema.safeParse({ rule: "r", moves: [{ id: "A", parts: [{ from: "a/", to: "b" }] }] }).success).toBe(false);
    expect(carryListSchema.safeParse({ rule: "r", moves: [{ ...one, extra: 1 }] }).success).toBe(false);
  });
});
