import type { Finding } from "./finding.ts";
import type { Module } from "./modules.ts";

/** A promise of a module: its id, and where it is written. */
export interface Promised {
  readonly id: string;
  readonly module: Module;
  readonly file: string;
  readonly line: number;
}

const ITEM = /^- ([^\s:]+): /;
const PROMISE_LIKE = /^[A-Za-z]+[0-9]*[-_]?[0-9]+[A-Za-z]*$/;
const K5 = /^[A-Z]{2}-[0-9]{3}$/;

/** The promises of a `SPEC.md`, and a finding for each promise-like list item whose token is not an id of K5. */
export const promisesOf = (module: Module, file: string, text: string): { readonly promises: Promised[]; readonly findings: Finding[] } => {
  const promises: Promised[] = [];
  const findings: Finding[] = [];
  text.split("\n").forEach((line, index) => {
    const [, id = ""] = ITEM.exec(line) ?? [];
    if (!PROMISE_LIKE.test(id)) return;
    if (K5.test(id)) promises.push({ id, module, file, line: index + 1 });
    else findings.push({ file, line: index + 1, text: `the id ${id} of a promise of module ${module.name} is not of the form of K5` });
  });
  return { promises, findings };
};

/** A finding for each use of an id after its first, in one `SPEC.md` or in two modules. */
export const repeatFindings = (promises: readonly Promised[]): Finding[] => {
  const first = new Map<string, Promised>();
  return promises.flatMap((promise) => {
    const earlier = first.get(promise.id);
    if (earlier === undefined) {
      first.set(promise.id, promise);
      return [];
    }
    return [{ file: promise.file, line: promise.line, text: `the id ${promise.id} of module ${promise.module.name} is used twice (first in ${earlier.file}:${earlier.line})` }];
  });
};
