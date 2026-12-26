export type Severity = 'error' | 'warning';
export interface SourceLoc { readonly file: string; readonly pointer?: string; readonly line?: number } // [data] file: relative to the product root, "/" separated. pointer: YAML path "events[2].guard" (spec files). line: 1-based (non-spec files)
export type CheckId = string & { readonly __check: never }; // K5 grammar
export type SubjectKind = 'product' | 'role' | 'aggregate' | 'field' | 'machine' | 'event' | 'rule' | 'invariant' | 'action' | 'query'
  | 'usecase' | 'table' | 'screen' | 'job' | 'notification' | 'config' | 'auth' | 'external' | 'surface' | 'guarantee' | 'token' | 'file';
export interface SubjectRef { readonly kind: SubjectKind; readonly id: string } // [data] the spec item that owns the problem. id = spec id; for 'file' the path
export interface Finding {                                                         // [data] the whole result of a check. No routing field (R19)
  readonly check: CheckId;
  readonly severity: Severity;
  readonly message: string;                       // what. Never empty
  readonly at: SourceLoc;                         // where
  readonly fix: string;                           // how to fix. Never empty
  readonly subject: SubjectRef;                   // required. Scope deferral and acceptance matching read it
  readonly reason?: string;                       // one of the check row's declared `reasons`, when the check has several causes
  readonly absent?: true;                         // "the counterpart the spec names does not exist yet" (set only by `missing`)
  readonly example?: Readonly<Record<string, string>>;      // counterexample, printed as a table
}
export type FindingInput = Omit<Finding, 'check' | 'severity' | 'absent'>;
export interface FindingFactory {                                                  // bound to one check id
  error(input: FindingInput): Finding;
  warning(input: FindingInput): Finding;
  missing(input: FindingInput): Finding;                                           // severity error, absent: true
}
export type Result<T> = { readonly ok: true; readonly value: T; readonly findings: readonly Finding[] } | { readonly ok: false; readonly findings: readonly Finding[] }; // ok is false exactly when hasError(findings)
export type Scope = { readonly all: true } | { readonly all: false; readonly subjects: readonly SubjectRef[] }; // [data]
