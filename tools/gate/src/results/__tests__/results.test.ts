import { describe, expect, it } from "vitest";
import { fake } from "../../__tests__/support.ts";
import { main } from "../../main.ts";
import { resultRuleIds } from "../judge.ts";
import { ALWAYS, BASE, BLOB, CI, GATE, HEAD, OTHER_BASE, OTHER_BLOB, OTHER_HEAD, baseFiles, greenResults, input, job, runResults, withJob } from "./support.ts";
import type { Raw } from "./support.ts";

// `gate results` through main with a fake interface (brief S0-2b-R1, items 1 and 8.1). A result set is accepted only for the jobs that the policy
// of the base names, and only when each of them is a `success` of this base and this head, from the workflow file of the base that the head leaves as it is.

const at = (name: string): string => `${CI}#${name}`;

interface Pair {
  readonly rule: string;
  readonly red: { readonly input: Raw; readonly found: readonly string[] };
  readonly silent: Raw;
}

/** One red case and its nearest silent case for every rule id of the command. */
const pairs: readonly Pair[] = [
  { rule: "job-skipped", red: { input: input({ results: withJob("checks", { conclusion: "skipped" }) }), found: [`job-skipped ${at("checks")}`] }, silent: input() },
  { rule: "job-neutral", red: { input: input({ results: withJob("checks", { conclusion: "neutral" }) }), found: [`job-neutral ${at("checks")}`] }, silent: input() },
  { rule: "job-not-success", red: { input: input({ results: withJob("db", { conclusion: "failure" }) }), found: [`job-not-success ${at("db")}`] }, silent: input() },
  { rule: "job-missing", red: { input: input({ results: greenResults().filter((r) => r.job !== "db") }), found: [`job-missing ${at("db")}`] }, silent: input() },
  {
    rule: "job-other-workflow",
    red: { input: input({ results: withJob("db", { workflow: GATE }) }), found: [`job-other-workflow ${at("db")}`] },
    // the same job name in another file beside the right one is not counted and not refused
    silent: input({ results: [...greenResults(), job("db", { workflow: GATE, conclusion: "failure", runId: 9999 })] }),
  },
  {
    rule: "workflow-changed",
    red: { input: input({ workflows: [{ path: CI, baseBlob: BLOB, headBlob: OTHER_BLOB }] }), found: [`workflow-changed ${CI}`] },
    silent: input({ workflows: [{ path: CI, baseBlob: OTHER_BLOB, headBlob: OTHER_BLOB }] }),
  },
  { rule: "head-mismatch", red: { input: input({ results: withJob("checks", { head: OTHER_HEAD }) }), found: [`head-mismatch ${at("checks")}`] }, silent: input() },
  { rule: "base-mismatch", red: { input: input({ results: withJob("checks", { base: OTHER_BASE }) }), found: [`base-mismatch ${at("checks")}`] }, silent: input() },
];

describe("gate results: every rule has a red case and its nearest silent case", () => {
  it("the cases cover exactly the rule ids that the command can answer with", () => {
    expect([...resultRuleIds].sort()).toEqual(pairs.map((p) => p.rule).sort());
  });

  it.each(pairs)("$rule: red names what differs", ({ red }) => {
    const res = runResults(red.input);
    expect(res.code).toBe(1);
    expect(res.found).toEqual(red.found);
    expect(res.out.at(-1)).toBe("gate results: 1 finding(s)");
  });

  it.each(pairs)("$rule: the nearest case is silent", ({ silent }) => {
    expect(runResults(silent)).toMatchObject({ code: 0, out: ["gate results: green"] });
  });
});

describe("gate results: the kind", () => {
  it("could not run when the kind is missing (a missing kind is not read as a kind that needs less)", () => {
    const res = runResults(input({ kind: undefined }));
    expect(res.code).toBe(2);
    expect(res.out[0]).toMatch(/^gate: could not run \(/);
  });

  it("could not run for a kind that is no kind of the gate", () => {
    expect(runResults(input({ kind: "contracts" })).code).toBe(2);
  });

  it.each(["module", "stopper", "gate-hotfix", "carry", "wiring"])("a %s PR does not need the job contract-minimal, and one that is there is not counted", (kind) => {
    expect(runResults(input({ kind })).code).toBe(0);
    expect(runResults(input({ kind, results: [...greenResults(), job("contract-minimal", { conclusion: "skipped" })] })).code).toBe(0);
  });

  it("a contract PR needs the job contract-minimal: success is green", () => {
    expect(runResults(input({ kind: "contract", results: [...greenResults(), job("contract-minimal")] }))).toMatchObject({ code: 0 });
  });

  it("a contract PR without the job is red", () => {
    const res = runResults(input({ kind: "contract" }));
    expect(res.code).toBe(1);
    expect(res.found).toEqual([`job-missing ${at("contract-minimal")}`]);
  });

  it.each([
    ["skipped", "job-skipped"],
    ["failure", "job-not-success"],
    ["neutral", "job-neutral"],
  ])("a contract PR whose contract-minimal is %s is red (%s)", (conclusion, rule) => {
    const res = runResults(input({ kind: "contract", results: [...greenResults(), job("contract-minimal", { conclusion })] }));
    expect(res.code).toBe(1);
    expect(res.found).toEqual([`${rule} ${at("contract-minimal")}`]);
  });
});

describe("gate results: which results are counted", () => {
  it("does not count the result of another event: a push that succeeded is no pull_request result", () => {
    const res = runResults(input({ results: [...greenResults().filter((r) => r.job !== "db"), job("db", { event: "push" })] }));
    expect(res.found).toEqual([`job-missing ${at("db")}`]);
  });

  it("does not count a failure of another event beside a success of a pull_request", () => {
    expect(runResults(input({ results: [...greenResults(), job("db", { event: "push", conclusion: "failure", runId: 5000 })] })).code).toBe(0);
    expect(runResults(input({ results: [...greenResults(), job("db", { event: "schedule", conclusion: "failure", runId: 5000 })] })).code).toBe(0);
  });

  it("does not count a success of another event beside a failure of a pull_request", () => {
    const res = runResults(input({ results: [...withJob("db", { conclusion: "failure", runId: 10 }), job("db", { event: "push", runId: 5000 })] }));
    expect(res.found).toEqual([`job-not-success ${at("db")}`]);
  });

  it("counts the run with the largest id: an old success and a new failure are red", () => {
    const res = runResults(input({ results: [...greenResults(), job("checks", { conclusion: "failure", runId: 2000 })] }));
    expect(res.found).toEqual([`job-not-success ${at("checks")}`]);
  });

  it("counts the run with the largest id: an old failure and a new success are green, whatever the order of the list", () => {
    const old = job("checks", { conclusion: "failure", runId: 900 });
    expect(runResults(input({ results: [old, ...greenResults()] })).code).toBe(0);
    expect(runResults(input({ results: [...greenResults(), old] })).code).toBe(0);
  });

  it("compares run ids as numbers, not as text", () => {
    const res = runResults(input({ results: [...greenResults(), job("checks", { conclusion: "failure", runId: 99 })] }));
    expect(res.code).toBe(0); // 99 is older than 1001
  });

  it("counts the last attempt of the run: a failed attempt and a rerun that succeeded are green", () => {
    const first = job("checks", { conclusion: "failure", attempt: 1 });
    const second = job("checks", { attempt: 2 });
    expect(runResults(input({ results: [first, second, job("secrets"), job("db")] })).code).toBe(0);
    expect(runResults(input({ results: [second, first, job("secrets"), job("db")] })).code).toBe(0);
  });

  it("counts the last attempt of the run: a success and a rerun that failed are red", () => {
    const first = job("checks", { attempt: 1 });
    const second = job("checks", { conclusion: "failure", attempt: 2 });
    for (const results of [[first, second], [second, first]]) {
      expect(runResults(input({ results: [...results, job("secrets"), job("db")] })).found).toEqual([`job-not-success ${at("checks")}`]);
    }
  });

  it("two results of one job, one run and one attempt that disagree are red whatever the order (an ambiguity is not a success)", () => {
    const won = job("checks");
    const lost = job("checks", { conclusion: "failure" });
    for (const results of [[won, lost], [lost, won]]) {
      expect(runResults(input({ results: [...results, job("secrets"), job("db")] })).found).toEqual([`job-not-success ${at("checks")}`]);
    }
  });

  it("counts the attempts of the newest run only: an attempt of an older run does not count even when it is later", () => {
    const old = job("checks", { conclusion: "failure", runId: 900, attempt: 5 });
    expect(runResults(input({ results: [old, ...greenResults()] })).code).toBe(0);
  });

  it("ignores a job that the policy does not name, whatever its conclusion", () => {
    const extra = [job("lint", { conclusion: "skipped" }), job("docs", { conclusion: "failure" }), job("other", { workflow: GATE, conclusion: "neutral" })];
    expect(runResults(input({ results: [...greenResults(), ...extra] })).code).toBe(0);
  });

  it("names every job that differs, not only the first", () => {
    const res = runResults(input({ results: withJob("checks", { conclusion: "skipped" }).map((r) => (r.job === "db" ? { ...r, head: OTHER_HEAD } : r)) }));
    expect(res.found).toEqual([`job-skipped ${at("checks")}`, `head-mismatch ${at("db")}`]);
  });

  it("names a workflow file that the head changed once, and judges the jobs of it as well", () => {
    const res = runResults(input({ workflows: [{ path: CI, baseBlob: BLOB, headBlob: OTHER_BLOB }], results: withJob("checks", { conclusion: "skipped" }) }));
    expect(res.found).toEqual([`workflow-changed ${CI}`, `job-skipped ${at("checks")}`]);
  });
});

describe("gate results: what it could not judge is exit 2, not red", () => {
  const stops = (res: { code: number; out: string[] }): void => {
    expect(res.code).toBe(2);
    expect(res.out).toHaveLength(1);
    expect(res.out[0]).toMatch(/^gate: could not run \(/);
  };

  it("an input file that is not there", () => {
    const f = fake(baseFiles());
    expect(main(["results", "in.json"], f.io)).toBe(2);
    expect(f.out).toEqual(["gate: could not run (in.json is not there)"]);
  });

  it("an input file that is empty", () => {
    stops(runResults(""));
  });

  it.each(["{", "[]", "null", '{"kind":"stopper"}'])("an input that does not fit (%s)", (text) => {
    stops(runResults(text));
  });

  it("a field that the input does not define (the input cannot bring its own policy)", () => {
    stops(runResults(input({ policy: { jobs: [] } })));
  });

  it.each([
    ["a base that is no commit id", { base: "abc" }],
    ["a head that is no commit id", { head: "xyz" }],
    ["a run id that is no whole number", { results: [job("secrets", { runId: 1.5 }), job("checks"), job("db")] }],
    ["an attempt that is zero", { results: [job("secrets", { attempt: 0 }), job("checks"), job("db")] }],
    ["a result without its conclusion", { results: [job("secrets", { conclusion: undefined }), job("checks"), job("db")] }],
    ["a blob that is no object id", { workflows: [{ path: CI, baseBlob: "no", headBlob: BLOB }] }],
  ])("%s", (_name, over) => {
    stops(runResults(input(over)));
  });

  it("a workflow that the input names twice with different blobs, in either order", () => {
    const one = { path: CI, baseBlob: BLOB, headBlob: BLOB };
    const two = { path: CI, baseBlob: BLOB, headBlob: OTHER_BLOB };
    stops(runResults(input({ workflows: [one, two] })));
    stops(runResults(input({ workflows: [two, one] })));
  });

  it("a workflow of the policy that the input has no blobs for", () => {
    stops(runResults(input({ workflows: [] })));
  });

  it("a policy that is not there", () => {
    stops(runResults(input(), {}));
  });

  it.each(["{", "[]", '{"jobs":"all"}', '{"jobs":[{"workflow":"x.yml","job":"a"}]}', '{"jobs":[{"workflow":"x.yml","job":"a","kinds":"some"}]}', '{"jobs":[{"workflow":"x.yml","job":"a","kinds":["nothing"]}]}'])(
    "a policy that does not fit (%s)",
    (text) => {
      stops(runResults(input(), { "tools/gate/results/policy.json": text }));
    },
  );
});

describe("gate results: the policy is the one of the base checkout", () => {
  const policy = (jobs: readonly Raw[]): Record<string, string> => ({ "tools/gate/results/policy.json": JSON.stringify({ jobs }) });

  it("judges the jobs that the policy names, whatever they are called", () => {
    const own = policy([{ workflow: GATE, job: "gate", kinds: "all" }]);
    const res = runResults(input({ results: [], workflows: [{ path: GATE, baseBlob: BLOB, headBlob: BLOB }] }), own);
    expect(res.found).toEqual([`job-missing ${GATE}#gate`]);
    expect(runResults(input({ results: [job("gate", { workflow: GATE })], workflows: [{ path: GATE, baseBlob: BLOB, headBlob: BLOB }] }), own).code).toBe(0);
  });

  it("needs the blobs of a workflow only for the jobs that the kind needs", () => {
    const own = policy([{ workflow: CI, job: "checks", kinds: "all" }, { workflow: GATE, job: "contract-minimal", kinds: ["contract"] }]);
    expect(runResults(input({ results: [job("checks")] }), own).code).toBe(0);
    expect(runResults(input({ kind: "contract", results: [job("checks")] }), own).code).toBe(2);
  });

  it("the real policy names the jobs of every kind and the one job of the contract kind", () => {
    const text = baseFiles()["tools/gate/results/policy.json"];
    const parsed: unknown = JSON.parse(text ?? "null");
    expect(parsed).toEqual({
      jobs: [
        ...ALWAYS.map((name) => ({ workflow: CI, job: name, kinds: "all" })),
        { workflow: CI, job: "contract-minimal", kinds: ["contract"] },
      ],
    });
  });
});

describe("gate results: the input and the output", () => {
  it("prints one line `rule path: sentence` for each finding and the last line", () => {
    const res = runResults(input({ results: withJob("checks", { conclusion: "skipped" }) }));
    expect(res.out).toHaveLength(2);
    expect(res.out[0]).toMatch(new RegExp(`^job-skipped ${CI}#checks: .+`));
    expect(res.out[1]).toBe("gate results: 1 finding(s)");
  });

  it("a result of another base is named even when it is the newest run", () => {
    const res = runResults(input({ results: [...greenResults(), job("checks", { base: OTHER_BASE, runId: 3000 })] }));
    expect(res.found).toEqual([`base-mismatch ${at("checks")}`]);
    expect(BASE).not.toBe(OTHER_BASE);
    expect(HEAD).not.toBe(OTHER_HEAD);
  });
});
