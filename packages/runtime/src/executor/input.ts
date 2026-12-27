// Internal to the runtime: the input of an operation, taken once and checked before anything else is asked.
import type { GuardValue } from "@kaninabe/contract/plan";
import type { Built } from "../permission/built.ts";
import { isUuid } from "../permission/facts.ts";
import type { ActionError, Result } from "../result/index.ts";

/** The target, and the state that the caller saw. Every value that travels to the database comes from here or from the plan. */
export interface Taken {
  readonly id: string;
  readonly seen: string;
}

export const invalid = (path: string, code: "required" | "unknown" | "invalid", message: string): { readonly ok: false; readonly error: ActionError } => ({
  ok: false,
  error: { kind: "invalid_input", issues: [{ path, code, message }] },
});

/** The input as the operation declares it. A key that is missing, one that nobody declared and one that is only inherited are refused, so that nothing a caller sends is dropped in silence. */
export function takeInput({ plan, step, rules, seenKey }: Built, input: Readonly<Record<string, GuardValue>>): Result<Taken, ActionError> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return invalid("", "invalid", "the input is no object");
  const keys = Reflect.ownKeys(input);
  const unknown = keys.find((key) => typeof key !== "string" || !step.inputKeys.includes(key));
  if (unknown !== undefined) return invalid(String(unknown), "unknown", `${plan.id} does not take this key`);
  const missing = step.inputKeys.find((key) => !keys.includes(key));
  if (missing !== undefined) return invalid(missing, "required", `${missing} is required`);
  const { id, [seenKey]: seen } = input;
  if (!isUuid(id)) return invalid("id", "invalid", "id is not a uuid in lower case");
  if (typeof seen !== "string" || !rules.machine.states.includes(seen)) return invalid(seenKey, "invalid", `${seenKey} is no state of ${step.aggregate}`);
  return { ok: true, value: { id, seen } };
}
