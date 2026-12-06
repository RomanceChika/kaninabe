import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  architectureSchema,
  basisRecordSchema,
  datesSchema,
  gateSchema,
  reviewRecordSchema,
  treeSchema,
} from "../schemas.ts";

const readJson = (path: string): unknown => JSON.parse(readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8"));

const A = "a".repeat(40);
const B = "b".repeat(40);
const link = (n: number, id: number): string => `https://github.com/OWNER/REPO/pull/${n}#issuecomment-${id}`;

const basis = {
  first: A,
  prev: [] as string[],
  basis: B,
  "reviewer-a": { sha: B, link: link(5, 11) },
  "reviewer-b": { sha: B, link: link(5, 12) },
};

const dates = {
  start: "2026-12-09",
  stages: { "0": { due: "2026-12-12", lanes: 4 }, "1": { due: "2026-12-28", lanes: 4 }, "2": { due: "2027-01-17", lanes: 5 } },
  checkpoints: { A: { due: "2026-12-19" }, B: { due: "2026-12-23" } },
  completion: { target: "2027-01-31", committed: "2027-02-14" },
  stop: { checkpointBNotMetBy: "2026-12-27", forecastLaterThan: "2027-02-14", pointsStages0and1: 150, pointsPer1000LinesFirst10ModulePrs: 2.3 },
  wip: { maxOpenHours: { externalReview: 48, other: 24 }, maxIdleHours: 12, maxOpen: { "0": 10, "1": 12 } },
};

describe("architecture sources", () => {
  it("accepts the two design files as they are", () => {
    const tree = readJson("arch/v3/module-tree.json");
    const gate = readJson("arch/v3/gate-data.json");
    expect(treeSchema.safeParse(tree).success).toBe(true);
    expect(gateSchema.safeParse(gate).success).toBe(true);
    expect(architectureSchema.safeParse({ tree, gate }).success).toBe(true);
  });

  it("refuses a field it does not know", () => {
    const gate = readJson("arch/v3/gate-data.json") as Record<string, unknown>;
    expect(gateSchema.safeParse({ ...gate, extra: 1 }).success).toBe(false);
  });

  it("refuses a module row with a wrong visibility", () => {
    const tree = readJson("arch/v3/module-tree.json") as { modules: Record<string, unknown>[] };
    const first = { ...tree.modules[0], visibility: "secret" };
    expect(treeSchema.safeParse({ ...tree, modules: [first] }).success).toBe(false);
  });
});

describe("review record", () => {
  it("accepts two full lowercase shas", () => {
    expect(reviewRecordSchema.safeParse({ "reviewer-a": A, "reviewer-b": B }).success).toBe(true);
  });

  it.each([
    ["a short sha", { "reviewer-a": "abc", "reviewer-b": B }],
    ["an upper case sha", { "reviewer-a": "A".repeat(40), "reviewer-b": B }],
    ["a missing second reviewer line", { "reviewer-a": A }],
    ["an extra line", { "reviewer-a": A, "reviewer-b": B, "reviewer-c": A }],
  ])("refuses %s", (_label, value) => {
    expect(reviewRecordSchema.safeParse(value).success).toBe(false);
  });
});

describe("basis record", () => {
  it("accepts the complete form", () => {
    expect(basisRecordSchema.safeParse(basis).success).toBe(true);
  });

  it("accepts a record with basis-prev lines after basis-first", () => {
    expect(basisRecordSchema.safeParse({ ...basis, prev: [A] }).success).toBe(true);
  });

  it.each([
    ["an answer for another commit", { ...basis, "reviewer-a": { sha: A, link: link(5, 11) } }],
    ["two answers in one comment", { ...basis, "reviewer-b": { sha: B, link: link(5, 11) } }],
    ["basis-prev without basis-first", { ...basis, first: undefined, prev: [A] }],
    ["a link with a leading zero in the pull request", { ...basis, "reviewer-a": { sha: B, link: link(5, 11).replace("pull/5", "pull/05") } }],
    ["a link with something after the id", { ...basis, "reviewer-a": { sha: B, link: `${link(5, 11)}x` } }],
    ["a link to another host", { ...basis, "reviewer-a": { sha: B, link: link(5, 11).replace("github.com", "example.com") } }],
  ])("refuses %s", (_label, value) => {
    expect(basisRecordSchema.safeParse(value).success).toBe(false);
  });
});

describe("plan/dates.json", () => {
  it("accepts the initial content of plan/dates.json", () => {
    expect(datesSchema.safeParse(dates).success).toBe(true);
  });

  it.each([
    ["a date without leading zeros", { ...dates, start: "2026-12-9" }],
    ["a missing completion", { ...dates, completion: undefined }],
    ["a stage key that is not a number", { ...dates, stages: { zero: { due: "2026-12-12", lanes: 4 } } }],
    ["zero lanes", { ...dates, stages: { "0": { due: "2026-12-12", lanes: 0 } } }],
  ])("refuses %s", (_label, value) => {
    expect(datesSchema.safeParse(value).success).toBe(false);
  });
});
