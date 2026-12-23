import { architectureSchema } from "../../shared/src/schemas.ts";
import { BasisListError, parseBasisPaths } from "../../shared/src/basis-paths.ts";
import type { BasisList } from "../../shared/src/basis-paths.ts";
import { basisRules } from "./basis.ts";
import type { Finding } from "./finding.ts";
import { loadFacts, stop } from "./load-facts.ts";
import type { Io } from "./main.ts";
import { jsonOf } from "./read-json.ts";

const LIST = "basis-paths.tsv";

const listOf = (io: Io): BasisList => {
  const text = io.read(LIST);
  if (text === undefined) return stop(`${LIST} is not there`);
  try {
    return parseBasisPaths(text);
  } catch (error) {
    return stop(`${LIST}: ${Reflect.get(Object(error), "message")}`); // the reader throws nothing else
  }
};

/** `gate basis <facts.json>`: the facts, then `architecture.json`, then the list of the base, each read and checked before the next. */
export const basisFindings = (file: string, io: Io): Finding[] => {
  const facts = loadFacts(file, io);
  const architecture = architectureSchema.parse(jsonOf(io, "architecture.json"));
  return basisRules(facts, listOf(io), architecture);
};
