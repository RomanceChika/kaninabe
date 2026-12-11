import { stop } from "../load-facts.ts";
import { REASONS } from "./reasons.ts";
import type { Sys } from "./sys.ts";

/** The decoder of text that must be UTF-8: it refuses an invalid byte and keeps a byte order mark. */
export const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** A git call that ended with one of the statuses that the caller accepts. */
interface Done {
  readonly status: number;
  readonly stdout: Buffer;
}

/**
 * One git call. A call that cannot be started, that ends with status 129 (the option `--attr-source` is not known), that passes the limit, or that ends
 * with a status the caller does not accept stops the run with a fixed reason (brief S0-2b3a, 4.4).
 */
export const gitAs = (sys: Sys, args: readonly string[], accepted: readonly number[]): Done => {
  const out = sys.git(args);
  if (out.kind === "not-started" || (out.kind === "done" && out.status === 129)) return stop(REASONS.gitStart);
  if (out.kind === "over-limit" || out.status === null || !accepted.includes(out.status)) return stop(REASONS.gitRead);
  return { status: out.status, stdout: out.stdout };
};

/** The bytes that a git call printed when it ended with status 0. */
export const gitOk = (sys: Sys, args: readonly string[]): Buffer => gitAs(sys, args, [0]).stdout;

/** The text of exactly `count` lines, each ended by a line feed. */
export const linesOf = (bytes: Buffer, count: number): string[] => {
  const lines = bytes.toString("utf8").split("\n");
  return lines.pop() === "" && lines.length === count ? lines : stop(REASONS.gitRead);
};

/** A count printed by a git call (`--count`). */
export const countOf = (sys: Sys, args: readonly string[]): number => {
  const [text] = linesOf(gitOk(sys, args), 1) as [string];
  return /^(0|[1-9][0-9]*)$/.test(text) ? Number(text) : stop(REASONS.gitRead);
};

/** The fields of a `-z` listing: every field ends with a NUL, and nothing follows the last one. */
export const fieldsOf = (bytes: Buffer): Buffer[] => {
  const fields: Buffer[] = [];
  let from = 0;
  for (let at = bytes.indexOf(0, from); at !== -1; at = bytes.indexOf(0, from)) {
    fields.push(bytes.subarray(from, at));
    from = at + 1;
  }
  return from === bytes.length ? fields : stop(REASONS.gitRead);
};
