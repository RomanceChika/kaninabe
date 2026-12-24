import { KINDS } from "../input.ts";
import type { Finding } from "../finding.ts";
import type { Io } from "../main.ts";
import { jsonOf } from "../read-json.ts";
import { resultsInputSchema, policySchema } from "./input.ts";
import { resultFindings } from "./judge.ts";

/** Where the base checkout holds the policy of `gate results`. */
export const POLICY = "tools/gate/results/policy.json";

/** The findings of `gate results <input.json>`. A kind that the input lacks stops the command (it is not read as a kind that needs less); the policy is read from the base checkout only. */
export const resultsFindings = (file: string, io: Io): Finding[] => {
  const input = resultsInputSchema.parse(jsonOf(io, file));
  const kind = input.kind;
  if (kind === undefined) throw new Error(`${file} has no kind; one of ${KINDS.join(", ")} is required`);
  return resultFindings(input, kind, policySchema.parse(jsonOf(io, POLICY)));
};
