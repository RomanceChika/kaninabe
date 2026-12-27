import { checkId, findingsFor, hasError, type Finding, type SubjectRef } from "@kaninabe/base/findings";
import type { Origin } from "./types.ts";

/** What a finding of the resolver says: a document in a wrong place, a value that is wrong, a legal text that this version
 * does not support, a second declaration of one name, something that must be there and is not or cannot be read. */
type Cause = "misplaced" | "invalid" | "unsupported" | "duplicate" | "missing";
const FACTORY = {
  misplaced: findingsFor(checkId("P0")),
  invalid: findingsFor(checkId("P4")),
  unsupported: findingsFor(checkId("P5")),
  duplicate: findingsFor(checkId("P6")),
  missing: findingsFor(checkId("P7")),
} as const satisfies Readonly<Record<Cause, unknown>>;

/** Where a problem stands, and whose it is. */
export interface Where {
  readonly origin: Origin;
  readonly subject: SubjectRef;
}
/** A name as a document writes it. */
export interface Named {
  readonly name: string;
  readonly origin: Origin;
}

/** Collects the findings of a part of the specification. */
export class Report {
  private readonly collected: Finding[] = [];

  get findings(): readonly Finding[] {
    return this.collected;
  }
  get failed(): boolean {
    return hasError(this.collected);
  }
  take(findings: readonly Finding[]): void {
    for (const finding of findings) this.collected.push(finding);
  }
  add(cause: Cause, { origin, subject }: Where, { message, fix }: { readonly message: string; readonly fix: string }): void {
    this.collected.push(FACTORY[cause].error({ message, fix, at: { file: origin.file, pointer: origin.pointer }, subject }));
  }

  /** Names every declaration behind the first one of its name. */
  unique(what: string, names: readonly Named[], subject: SubjectRef): void {
    const first = new Map<string, Origin>();
    for (const { name, origin } of names) {
      const earlier = first.get(name);
      if (earlier === undefined) first.set(name, origin);
      else this.add("duplicate", { origin, subject }, { message: `The ${what} \`${name}\` is written twice; the first one is at \`${earlier.pointer}\` of ${earlier.file}.`, fix: "Remove one of them, or give it another name." });
    }
  }
  /** Names every text that `problemOf` refuses as a name. */
  spelled(what: string, names: readonly Named[], { subject, problemOf }: { readonly subject: SubjectRef; readonly problemOf: (text: string) => string | null }): void {
    for (const { name, origin } of names) {
      const problem = problemOf(name);
      if (problem !== null) this.add("invalid", { origin, subject }, { message: `The ${what} \`${name}\` ${problem}.`, fix: "Give it another name." });
    }
  }
}
