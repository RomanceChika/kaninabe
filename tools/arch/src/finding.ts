import type { CheckId } from "../../checks.table.ts";

export interface Finding {
  readonly check: CheckId;
  readonly path: string;
  readonly message: string;
}

/** A tracked-file snapshot: path → text. `arch check` reads nothing else. */
export type Snapshot = Readonly<Record<string, string>>;

export const finding = (check: CheckId, path: string, message: string): Finding => ({ check, path, message });
