import { readRoot } from "../../../../shared/src/__tests__/read-root.ts";
import { fake } from "../../__tests__/support.ts";
import { main } from "../../main.ts";

// Builders of the input of `gate results` (brief S0-2b-R1). Plain data only: what the command does with it is what the tests judge.

export type Raw = Record<string, unknown>;

export const CI = ".github/workflows/ci.yml";
export const GATE = ".github/workflows/pr-gate.yml";
export const POLICY = "tools/gate/results/policy.json";
export const BASE = "b".repeat(40);
export const HEAD = "c".repeat(40);
export const OTHER_BASE = "d".repeat(40);
export const OTHER_HEAD = "e".repeat(40);
export const BLOB = "a".repeat(40);
export const OTHER_BLOB = "f".repeat(40);

/** The jobs that the real policy names for every kind. */
export const ALWAYS = ["secrets", "checks", "db"] as const;

/** One result of one job of one run, for the base and the head of the PR in hand, unless a case changes it. */
export const job = (name: string, over: Raw = {}): Raw => ({
  workflow: CI,
  job: name,
  event: "pull_request",
  conclusion: "success",
  runId: 1001,
  attempt: 1,
  base: BASE,
  head: HEAD,
  ...over,
});

export const greenResults = (): Raw[] => ALWAYS.map((name) => job(name));

/** The complete input of a PR of a kind that needs only the three jobs of every kind; a case names what it changes (an `undefined` value drops the key). */
export const input = (over: Raw = {}): Raw => {
  const whole: Raw = {
    kind: "stopper",
    base: BASE,
    head: HEAD,
    results: greenResults(),
    workflows: [{ path: CI, baseBlob: BLOB, headBlob: BLOB }],
    ...over,
  };
  return Object.fromEntries(Object.entries(whole).filter(([, value]) => value !== undefined));
};

/** The three jobs, with the result of one of them changed. */
export const withJob = (name: string, over: Raw): Raw[] => greenResults().map((r) => (r.job === name ? { ...r, ...over } : r));

/** The files of the base checkout that the command reads: the policy of the real tree, unless a case brings its own. */
export const baseFiles = (): Record<string, string> => ({ [POLICY]: readRoot(POLICY) });

/** `gate results` on an input (an object is written as JSON; a string is written as it is) through a fake interface: the exit code, every line, and the `rule path` of each finding. */
export const runResults = (data: unknown, files: Record<string, string> = baseFiles()): { code: number; out: string[]; found: string[] } => {
  const f = fake({ ...files, "in.json": typeof data === "string" ? data : JSON.stringify(data) });
  const code = main(["results", "in.json"], f.io);
  return { code, out: f.out, found: f.out.slice(0, -1).map((line) => line.slice(0, line.indexOf(":"))) };
};
