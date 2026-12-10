import { readBindings } from "../../shared/src/bindings.ts";
import type { Bindings } from "../../shared/src/bindings.ts";
import type { Finding } from "./finding.ts";
import { loadFacts, stop } from "./load-facts.ts";
import type { Io } from "./main.ts";
import { BINDINGS, reviewRecord } from "./review-record.ts";

/** The base's `bindings.yaml`, parsed; the gate stops when it is not there or not readable. */
const readBase = (io: Io): Bindings => {
  const text = io.read(BINDINGS);
  if (text === undefined) return stop(`${BINDINGS} is not there`);
  try {
    return readBindings(text);
  } catch (error) {
    return stop(`${BINDINGS}: ${String(error).replace(/^Error: /, "")}`);
  }
};

/** `gate review-record <facts.json>`: the facts from the input file, the bindings from the base's `bindings.yaml`, nothing else. */
export const reviewRecordFindings = (file: string, io: Io): Finding[] => {
  const facts = loadFacts(file, io);
  return reviewRecord(facts, readBase(io));
};
