import { isBlock, readBindings } from "../../shared/src/bindings.ts";
import type { Bindings } from "../../shared/src/bindings.ts";
import type { Finding } from "./finding.ts";
import { factsSchema, isChain } from "./facts.ts";
import type { Facts } from "./facts.ts";
import type { Io } from "./main.ts";
import { reviewRecord } from "./review-record.ts";
import type { Role, Roles } from "./review-record.ts";

/** A run that cannot give a verdict; the reason is fixed text (brief S0-2b1, 4.8): nothing of the input is in it. */
export class CouldNotRun extends Error {}

const BINDINGS = "bindings.yaml";
const ROLES = ["implementer", "reviewer-a", "reviewer-b"] as const;
const KEYS = ["service", "model"] as const;

const stop = (reason: string): never => {
  throw new CouldNotRun(reason);
};

const factsOf = (file: string, io: Io): Facts => {
  const text = io.read(file);
  if (text === undefined) return stop("the facts file is not there");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return stop("the facts file is not JSON");
  }
  const parsed = factsSchema.safeParse(json);
  if (!parsed.success) return stop(`the facts do not fit the schema (${parsed.error.issues.length} issue(s))`);
  return isChain(parsed.data) ? parsed.data : stop("the commits are not a chain from the merge base to the head");
};

const roleOf = (bindings: Bindings, name: (typeof ROLES)[number]): Role => {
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
  const facts = factsOf(file, io);
  return reviewRecord(facts, rolesOf(io));
};
