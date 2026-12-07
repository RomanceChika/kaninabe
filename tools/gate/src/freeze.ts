import type { Architecture } from "../../shared/src/schemas.ts";
import { finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { globMatches } from "./glob.ts";
import type { ScopeInput } from "./input.ts";
import { securityFixFindings } from "./security-fix.ts";

/**
 * `gate freeze`: a PR may change only paths on the allowlist of `architecture.json`; a frozen path needs the one
 * exception kind, `frozen-security-fix`, with two reviewer lines and a test path (brief S0-2a, 4.2).
 */
export const freeze = (input: ScopeInput, architecture: Architecture): Finding[] => {
  if (input.kind === "frozen-security-fix") return securityFixFindings(input);
  const { allow, allowRootFiles } = architecture.gate.freeze;
  const allowed = (path: string): boolean => allowRootFiles.includes(path) || allow.some((glob) => globMatches(glob, path));
  return input.paths.filter((p) => !allowed(p)).map((p) => finding("frozen-path", p, `${p} is not on the allowlist of the freeze`));
};
