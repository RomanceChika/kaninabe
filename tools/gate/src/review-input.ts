import { readBindings } from "../../shared/src/bindings.ts";
import type { Bindings } from "../../shared/src/bindings.ts";
import { configPaths } from "./ai-tool-config.ts";
import type { Finding } from "./finding.ts";
import { loadFacts, stop } from "./load-facts.ts";
import type { Io } from "./main.ts";
import { BINDINGS, BINDINGS_REASONS, reviewRecord, waitingRules, waitsForLines } from "./review-record.ts";

/** A text of `bindings.yaml`, parsed; the gate stops with the reader's own line when it is not readable (the one place that line is formed). */
export const parseBindings = (text: string): Bindings => {
  try {
    return readBindings(text);
  } catch (error) {
    return stop(`${BINDINGS}: ${String(error).replace(/^Error: /, "")}`);
  }
};

/** The base's `bindings.yaml`, parsed; the gate stops when it is not there or not readable. */
const readBase = (io: Io): Bindings => {
  const text = io.read(BINDINGS);
  return text === undefined ? stop(BINDINGS_REASONS.missing) : parseBindings(text);
};

/** `gate review-record <facts.json>`: the facts from the input file, the bindings and configuration list from the base. */
export const reviewRecordFindings = (file: string, io: Io): Finding[] => {
  const facts = loadFacts(file, io);
  const paths = configPaths(io, facts.netDiff);
  return reviewRecord(facts, readBase(io), paths);
};

/** What waits for a round of reviewer-b that is not there yet (ST-116), from the same facts file: the rules of the record gate, and whether the reviewer lines of the scope do. */
export const reviewRecordWaiting = (file: string, io: Io): { readonly rules: readonly string[]; readonly lines: boolean } => {
  const facts = loadFacts(file, io);
  return { rules: waitingRules(facts), lines: waitsForLines(facts) };
};
