import { describe, expect, it } from "vitest";
import { wrongCounts } from "../../../shared/src/__tests__/wrong-counts.ts";
import { matchCommand, usageLines } from "../../../shared/src/commands.ts";
import { commands } from "../commands.table.ts";
import { emptyTotals, plain, record, repo, report, run, started, temporary } from "./support.ts";

const brief = (version: number, role = "reviewer-a") => ({ scope: "brief", role, brief: String(version).repeat(64), verdict: "clear" });
const full = { scope: "full", role: "reviewer-a", commit: "a".repeat(40), verdict: "clear" };
const answer = "https://github.com/owner/project/pull/1#issuecomment-2";
const findings = (causes: Record<string, number>) => ({ verdict: "findings", causes });

const rounds = (versions: number, reviews: number) => [
  ...Array.from({ length: versions }, (_, i) => brief(i)),
  ...Array.from({ length: reviews }, (_, i) => ({ ...full, commit: String(i).repeat(40) })),
];

describe("feedback-loop.md report", () => {
  it.each(["reviewer-a", "reviewer-b"])("counts a version once when reviewer-a and %s read it, and only full reviews by reviewer-a", (role) => {
    const r = repo();
    r.unit("ST-1", started, [
      { ...brief(1), ...findings({ process: 2 }) },
      { ...brief(1, role), from: "9".repeat(64) }, // the records before ST-245 have it
      brief(2, "reviewer-b"),
      full,
      { ...full, role: "reviewer-b", answer, ...findings({ process: 1 }) },
    ]);
    expect(run(r.cwd)).toEqual(report(
      "ST-1 brief-versions 2 full-rounds 1 lead-time unknown over-target no causes process=3",
      "total causes process=3",
      "over-target none",
    ));
  });

  it("counts causes from every scope in CAUSES order, skipping zeros, and no plan round as a brief version", () => {
    const r = repo();
    r.unit("ST-2", started, [
      { ...full, ...findings({ "code-rule": 2 }) },
      { ...brief(1), scope: "plan", plan: "2".repeat(64) },
      { ...full, scope: "basis", ...findings({ "test-gap": 3, process: 1 }) },
      { ...full, scope: "diff", since: "b".repeat(40), ...findings({ external: 2 }) },
      { ...full, scope: "intent", role: "reviewer-b", answer, ...findings({ withdrawn: 1, process: 4 }) },
    ]);
    expect(run(r.cwd)).toEqual(report(
      "ST-2 brief-versions 0 full-rounds 1 lead-time unknown over-target no causes withdrawn=1,external=2,process=5,test-gap=3,code-rule=2",
      "total causes withdrawn=1,external=2,process=5,test-gap=3,code-rule=2",
      "over-target none",
    ));
  });

  it("sorts ids, flags either count above three and limits both totals with --unit", () => {
    const r = repo();
    r.unit("ST-3", started, [...rounds(3, 4), { ...brief(0), ...findings({ process: 2 }) }]);
    r.unit("ST-2", started, rounds(3, 3));
    r.unit("ST-1", started, [...rounds(4, 3), { ...brief(0), ...findings({ "brief-gap": 1, process: 3 }) }]);
    const first = "ST-1 brief-versions 4 full-rounds 3 lead-time unknown over-target yes causes brief-gap=1,process=3";
    const second = "ST-2 brief-versions 3 full-rounds 3 lead-time unknown over-target no causes none";
    const third = "ST-3 brief-versions 3 full-rounds 4 lead-time unknown over-target yes causes process=2";
    expect(run(r.cwd)).toEqual(report(first, second, third, "total causes brief-gap=1,process=5", "over-target ST-1 ST-3"));
    expect(run(r.cwd, "--unit", "ST-3")).toEqual(report(third, "total causes process=2", "over-target ST-3"));
    expect(run(r.cwd, "--unit", "ST-2")).toEqual(report(second, ...emptyTotals));
  });

  it("sorts ids as strings in ascending order (ST-10 before ST-9)", () => {
    const r = repo();
    r.unit("ST-9");
    r.unit("ST-10");
    r.unit("ST-1");
    expect(run(r.cwd)).toEqual(report(plain("ST-1", "unknown"), plain("ST-10", "unknown"), plain("ST-9", "unknown"), ...emptyTotals));
  });

  it("uses the file stem when unit is absent, including for the brief and history", () => {
    const r = repo();
    r.unit("ST-1");
    r.write("records/ST-1.json", JSON.stringify({ ...record("ST-1"), unit: undefined }));
    r.commit("2026-12-01T09:45:00Z");
    expect(run(r.cwd, "--unit", "ST-1")).toEqual(report(plain("ST-1", "0:45"), ...emptyTotals));
  });

  it("prints only the two totals without records", () => {
    const r = repo();
    expect(run(r.cwd)).toEqual(report(...emptyTotals));
    r.write("records/notes.txt", "not a record");
    expect(run(r.cwd)).toEqual(report(...emptyTotals));
  });
});

const stop = { code: 2, stdout: "", stderr: expect.stringMatching(/^metrics: .+/) };
const usage = { code: 2, stdout: usageLines("metrics", commands).join("\n") + "\n", stderr: "" };

describe("refusals", () => {
  it.each([
    ["invalid JSON", "{"],
    ["unknown key", JSON.stringify({ ...record("A"), extra: true })],
    ["unknown cause", JSON.stringify(record("A", [{ ...full, ...findings({ other: 1 }) }]))],
    ["id mismatch", JSON.stringify({ ...record("A"), id: "B" })],
    ["unit mismatch", JSON.stringify({ ...record("A"), unit: "B" })],
    // Until ST-245 only a clear brief round could have `from`, and only a sha256.
    ["from on the record", JSON.stringify({ ...record("A"), from: "9".repeat(64) })],
    ["from on a brief round with findings", JSON.stringify(record("A", [{ ...brief(1), ...findings({ process: 1 }), from: "9".repeat(64) }]))],
    ["from on a full round", JSON.stringify(record("A", [{ ...full, from: "9".repeat(64) }]))],
    ["from that is longer than a sha256", JSON.stringify(record("A", [{ ...brief(1), from: "9".repeat(65) }]))],
    ["from in upper case", JSON.stringify(record("A", [{ ...brief(1), from: "A".repeat(64) }]))],
    ["__proto__ beside from", JSON.stringify(record("A", [{ ...brief(1), from: "9".repeat(64), ["__proto__"]: { extra: 1 } }]))],
    ["from that starts with another character", JSON.stringify(record("A", [{ ...brief(1), from: "x" + "9".repeat(64) }]))],
  ])("stops on %s", (_name, text) => {
    const r = repo();
    r.write("records/A.json", text);
    expect(run(r.cwd)).toEqual(stop);
  });

  it("stops outside a work tree", () => {
    expect(run(temporary())).toEqual(stop);
  });

  it("stops when records is a file and not a folder", () => {
    const r = repo();
    r.write("records", "not a folder");
    expect(run(r.cwd)).toEqual(stop);
  });

  it("rejects a repeated option, an absent id and a path even if the file exists", () => {
    const r = repo();
    r.unit("A");
    r.unit("B");
    r.write("x.json", JSON.stringify(record("x")));
    expect(run(r.cwd, "--unit", "A", "--unit", "B")).toEqual(stop);
    expect(run(r.cwd, "--unit", "A", "--unit", "A")).toEqual(stop);
    expect(run(r.cwd, "--unit", "C")).toEqual(stop);
    expect(run(r.cwd, "--unit", "../x")).toEqual(stop);
  });

  it.each(["--unknown", "--unit"])("prints usage on stdout for %s alone", (option) => {
    expect(run(repo().cwd, option)).toEqual(usage);
  });

  it.each(wrongCounts(commands))("takes the argument count from the table for %s", (_name, args) => {
    expect(matchCommand(commands, args)).toBeUndefined();
    expect(run(repo().cwd, ...args)).toEqual(usage);
  });
});
