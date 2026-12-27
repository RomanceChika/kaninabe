// The entry `@kaninabe/runtime/result` (interface book, section 22): what an action answers. Types only.

export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export interface FieldIssue {
  readonly path: string;
  readonly code: string;
  readonly message: string;
}

export type ActionError =
  | { readonly kind: "invalid_input"; readonly issues: readonly FieldIssue[] }
  | { readonly kind: "guard_unsatisfied"; readonly event: string; readonly blockedBy: "state" | "guard"; readonly reason: string; readonly retryAt?: string }
  | { readonly kind: "forbidden"; readonly event: string; readonly role: string; readonly mfaRequired?: true }
  | { readonly kind: "invariant_violated"; readonly invariant: string; readonly edge?: { readonly trigger: string; readonly count: number } }
  | { readonly kind: "temporarily_unavailable"; readonly commit?: "not_committed" | "unknown" }
  | { readonly kind: "misconfigured"; readonly commit: "not_committed" };

export type ActionResult<T> = Result<T, ActionError>;
