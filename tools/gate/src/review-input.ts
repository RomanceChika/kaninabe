import { isBlock, readBindings } from "../../shared/src/bindings.ts";
import type { Bindings } from "../../shared/src/bindings.ts";
import type { Finding } from "./finding.ts";
import { loadFacts, stop } from "./load-facts.ts";
import type { Io } from "./main.ts";
import { BINDINGS, reviewRecord } from "./review-record.ts";
import type { Role, Roles } from "./review-record.ts";

type RoleName = "implementer" | "reviewer-a" | "reviewer-b";
const KEYS = ["service", "model"] as const;

const roleOf = (bindings: Bindings, name: RoleName): Role => {
  const block = bindings[name];
  const pick = (key: (typeof KEYS)[number]): string => {
    const value = block !== undefined && isBlock(block) ? block[key] : undefined;
    return typeof value === "string" && value !== "" ? value : stop(`${BINDINGS}: role ${name} has no ${key}`);
  };
  return { service: pick("service"), model: pick("model") };
};

const rolesOf = (io: Io): Roles => {
  const text = io.read(BINDINGS);
  if (text === undefined) return stop(`${BINDINGS} is not there`);
  let bindings: Bindings;
  try {
    bindings = readBindings(text);
  } catch (error) {
    return stop(`${BINDINGS}: ${String(error).replace(/^Error: /, "")}`);
  }
  return { implementer: roleOf(bindings, "implementer"), "reviewer-a": roleOf(bindings, "reviewer-a"), "reviewer-b": roleOf(bindings, "reviewer-b") };
};

/** `gate review-record <facts.json>`: the facts from the input file, the bindings from the base's `bindings.yaml`, nothing else. */
export const reviewRecordFindings = (file: string, io: Io): Finding[] => {
  const facts = loadFacts(file, io);
  return reviewRecord(facts, rolesOf(io));
};
