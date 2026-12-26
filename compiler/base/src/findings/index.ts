import type { CheckId, Finding, FindingFactory, FindingInput, Scope, SubjectRef } from "./types.ts";

export type * from "./types.ts";
export { toCanonicalJson } from "./canonical-json.ts";
export { sortFindings } from "./sort.ts";

const CHECK_ID = /^[A-Z]{1,3}[0-9]+(\.[a-z_]+)?$/u;
const isCheckId = (text: string): text is CheckId => CHECK_ID.test(text);

export function checkId(text: string): CheckId {
  if (!isCheckId(text)) throw new Error(`not a check id: ${JSON.stringify(text)}`);
  return text;
}

const built = (check: CheckId, severity: Finding["severity"], input: FindingInput): Finding => {
  if ([input.message, input.fix, input.at.file].some((text) => text.trim() === "")) throw new Error(`${check}: a finding needs a message, a fix and a file`);
  // A whole finding can be passed as an input: its `absent` must not come through.
  const copy: FindingInput & { absent?: true } = { ...input };
  delete copy.absent;
  return { ...copy, check, severity };
};

export function findingsFor(check: CheckId): FindingFactory {
  return {
    error: (input) => built(check, "error", input),
    warning: (input) => built(check, "warning", input),
    missing: (input) => ({ ...built(check, "error", input), absent: true }),
  };
}

export function hasError(findings: readonly Finding[]): boolean {
  return findings.some((finding) => finding.severity === "error");
}

export function inScope(scope: Scope, subject: SubjectRef): boolean {
  return scope.all || scope.subjects.some((listed) => listed.kind === subject.kind && listed.id === subject.id);
}
