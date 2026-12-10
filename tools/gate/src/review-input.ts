import { readBindings } from "../../shared/src/bindings.ts";
import type { Bindings } from "../../shared/src/bindings.ts";
import { castOf } from "./casts.ts";
import type { Finding } from "./finding.ts";
import { loadFacts, stop } from "./load-facts.ts";
import type { Io } from "./main.ts";
import { BINDINGS, reviewRecord } from "./review-record.ts";
import type { Roles } from "./review-record.ts";

/** The roles of the default cast of the base's `bindings.yaml`; the gate stops when that cast is not well formed and active. */
const defaultRoles = (io: Io): Roles => {
  const text = io.read(BINDINGS);
  if (text === undefined) return stop(`${BINDINGS} is not there`);
  let bindings: Bindings;
  try {
    bindings = readBindings(text);
  } catch (error) {
    return stop(`${BINDINGS}: ${String(error).replace(/^Error: /, "")}`);
  }
  const cast = castOf(bindings, "default");
  return typeof cast === "string" || cast.state !== "active" ? stop(`${BINDINGS}: the default cast is not well formed`) : cast.roles;
};

/** `gate review-record <facts.json>`: the facts from the input file, the bindings from the base's `bindings.yaml`, nothing else. */
export const reviewRecordFindings = (file: string, io: Io): Finding[] => {
  const facts = loadFacts(file, io);
  return reviewRecord(facts, defaultRoles(io));
};
