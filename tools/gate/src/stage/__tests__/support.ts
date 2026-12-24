import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { nodeIo } from "../../node-io.ts";
import { fake } from "../../__tests__/support.ts";
import { main } from "../../main.ts";

export const COMMIT = "a".repeat(40);
export const NOON = "2026-12-24T12:00:00+09:00";

/** A table of dates with the given due days of stages 0 and 1 (stage 2 has none unless given); `more` adds stages by their number and the given offset; the other values are the ones of the schema's smallest accepted table. */
export const datesOf = (due0: string | null, due1: string | null = null, offset = "+09:00", due2: string | null = null, more: Record<string, string | null> = {}): string =>
  JSON.stringify({
    offset,
    start: null,
    stage1Opens: null,
    stages: { "0": { due: due0, lanes: 4 }, "1": { due: due1, lanes: 4 }, "2": { due: due2, lanes: 4 }, ...Object.fromEntries(Object.entries(more).map(([stage, due]) => [stage, { due, lanes: 4 }])) },
    checkpoints: {},
    completion: { target: null, committed: null },
    stop: { checkpointBNotMetBy: null, forecastLaterThan: null, pointsStages0and1: 150, pointsPer1000LinesFirst10ModulePrs: 2.3, interfaceChange: { windowDays: 7, maxMergedContractPrs: 5, sameBoundaryChanges: 2 } },
    wip: { maxOpenHours: { externalReview: 48, other: 24 }, maxIdleHours: 12, maxOpen: { "0": 10 } },
    givenRestrictedFrom: "2026-12-25T00:00Z",
  });

/** The exit list: stage 0 has items a and b, stage 1 has item c. */
export const LIST = JSON.stringify({
  stages: [
    { stage: "0", items: [{ id: "a", must: "x" }, { id: "b", must: "y" }] },
    { stage: "1", items: [{ id: "c", must: "z" }] },
  ],
});

/** The unit table: U0, U1, U2 are of stage 0, 1, 2; U3, U10, U11 of stage 3, 10, 11. */
export const UNITS = JSON.stringify({ units: [["U0", 0], ["U1", 1], ["U2", 2], ["U3", 3], ["U10", 10], ["U11", 11]].map(([id, stage]) => ({ id, stage })) });

/** An exit list that has the given stages, each with the given items (the `must` of an item is a made-up one). */
export const listOf = (stages: Record<string, readonly string[]>): string =>
  JSON.stringify({ stages: Object.entries(stages).map(([stage, ids]) => ({ stage, items: ids.map((id) => ({ id, must: "x" })) })) });

/** The record that completes stage N, for a list built by `listOf({ [N]: ["i"] })`. */
export const doneOf = (stage: string): Record<string, string> => ({ [`plan/exit-records/${stage}.json`]: recordOf(stage, ["i"]) });

export const recordOf = (stage: string, ids: readonly string[]): string => JSON.stringify({ stage, commit: COMMIT, items: ids.map((id) => ({ id, evidence: "e" })) });

/** The record that completes stage 0, and the one that completes stage 1. */
export const DONE0 = { "plan/exit-records/0.json": recordOf("0", ["a", "b"]) };
export const DONE1 = { "plan/exit-records/1.json": recordOf("1", ["c"]) };

/** What `gate stage in.json` printed and answered for an input and the files of the base checkout (the defaults hold a due day for stage 0 only). */
export const run = (input: unknown, files: Record<string, string | undefined> = {}): { code: number; out: string[] } => {
  const all: Record<string, string | undefined> = {
    "in.json": typeof input === "string" ? input : JSON.stringify(input),
    "plan/dates.json": datesOf("2026-12-25"),
    "plan/stage-exit.json": LIST,
    "arch/v3/work-units.json": UNITS,
    ...files,
  };
  /** A file given as `undefined` is not there. */
  const f = fake(Object.fromEntries(Object.entries(all).flatMap(([path, text]) => (text === undefined ? [] : [[path, text]]))));
  return { code: main(["stage", "in.json"], f.io), out: f.out };
};

/** The findings reduced to `<rule> <path>`. */
export const named = (out: readonly string[]): string[] => out.slice(0, -1).map((line) => line.split(": ")[0] ?? "");

export const pr = (unit: string, now = NOON): { for: "pr"; unit: string; now: string } => ({ for: "pr", unit, now });
export const nightly = (now: string): { for: "nightly"; now: string } => ({ for: "nightly", now });

/** What `gate stage in.json` printed and answered over a real folder (a case about the bytes of a file needs bytes); the files are text or bytes. */
export const runOnDisk = (files: Record<string, string | Buffer>): { code: number; out: string[] } => {
  const dir = mkdtempSync(path.join(tmpdir(), "stage-test-"));
  try {
    const all: Record<string, string | Buffer> = { "in.json": JSON.stringify(nightly(NOON)), "plan/dates.json": datesOf("2026-12-25"), "plan/stage-exit.json": LIST, "arch/v3/work-units.json": UNITS, ...files };
    for (const [file, content] of Object.entries(all)) {
      mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      writeFileSync(path.join(dir, file), content);
    }
    const out: string[] = [];
    const real = nodeIo(dir);
    return { code: main(["stage", "in.json"], { read: real.read, out: (line) => { out.push(line); } }), out };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
