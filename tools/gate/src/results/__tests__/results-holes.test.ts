import { describe, expect, it } from "vitest";
import { resultRuleIds } from "../judge.ts";
import { CI, POLICY, baseFiles, input, runResults, withJob } from "./support.ts";

// The holes that the first full review of S0-2b-R1 found in `gate results` (brief S0-2b-R1, items 1 and 8.1): a conclusion is data, so a word that is also a property of
// every object is just another conclusion that is not `success`; and a policy that names no job is no policy.

describe("gate results: a conclusion that is a property name of every object", () => {
  it.each(["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"])("%s is a finding of the rule job-not-success, and the exit is red", (conclusion) => {
    const res = runResults(input({ results: withJob("checks", { conclusion }) }));
    expect(res.code).toBe(1);
    expect(res.found).toEqual([`job-not-success ${CI}#checks`]);
    expect(resultRuleIds).toContain("job-not-success");
  });

  it("success in capitals is not success", () => {
    expect(runResults(input({ results: withJob("checks", { conclusion: "SUCCESS" }) })).found).toEqual([`job-not-success ${CI}#checks`]);
  });
});

describe("gate results: the policy is read strictly", () => {
  it("a policy that names no job could not be judged (exit 2), whatever the results are", () => {
    const res = runResults(input(), { ...baseFiles(), [POLICY]: '{"jobs":[]}' });
    expect(res.code).toBe(2);
    expect(res.out).toHaveLength(1);
    expect(res.out[0]).toMatch(/^gate: could not run \(/);
  });

  it("a policy that names no job could not be judged even when the results are empty", () => {
    expect(runResults(input({ results: [] }), { ...baseFiles(), [POLICY]: '{"jobs":[]}' }).code).toBe(2);
  });
});
