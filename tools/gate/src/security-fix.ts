import type { ScopeInput } from "./input.ts";
import { PR, finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { isTestPath } from "./glob.ts";

/** The two things a `frozen-security-fix` needs besides its paths: two reviewer lines and a test path in the same diff (rule R46). */
export const securityFixFindings = (input: ScopeInput): Finding[] => [
  ...(input.reviewerLines < 2 ? [finding("reviewers", PR, "a frozen-security-fix needs two reviewer lines")] : []),
  ...(input.paths.some(isTestPath) ? [] : [finding("security-fix-test", PR, "a frozen-security-fix needs a test path in the same diff")]),
];
