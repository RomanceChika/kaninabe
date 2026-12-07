import { z } from "zod";
import { factsSchema } from "../facts.ts";
import { stop } from "../load-facts.ts";
import type { Io } from "../main.ts";
import { sha } from "../record.ts";
import { outputPlace } from "./checkout.ts";
import { prFacts } from "./facts.ts";
import { history } from "./history.ts";
import { REASONS } from "./reasons.ts";
import type { Sys } from "./sys.ts";
import path from "node:path";

const request = z.strictObject({
  base: sha,
  head: sha,
  repository: factsSchema.shape.repository,
  pr: factsSchema.shape.pr,
  out: z.string().min(1),
});

const readRequest = (file: string, io: Io): z.infer<typeof request> => {
  const text = io.read(file) ?? stop(REASONS.requestMissing);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return stop(REASONS.requestNotJson);
  }
  const parsed = request.safeParse(json);
  return parsed.success ? parsed.data : stop(REASONS.requestSchema);
};

/** The text of the facts file: the facts checked against their schema before anything is written (a failure here is a defect of collect). */
export const outputText = (facts: unknown): string => {
  const checked = factsSchema.safeParse(facts);
  return checked.success ? `${JSON.stringify(checked.data, null, 2)}\n` : stop(REASONS.invalidOutput);
};

/** One step that writes into the output parent: any failure is the one fixed reason. */
const writing = <T>(step: () => T): T => {
  try {
    return step();
  } catch {
    return stop(REASONS.outWrite);
  }
};

/** The temporary directory is renamed to `name` as the last step; on any failure it is removed and `name` is not made. */
const publish = (sys: Sys, parent: string, name: string, text: string): void => {
  const temp = writing(() => sys.makeTemp(parent));
  try {
    writing(() => sys.write(path.join(temp, "facts.json"), text));
    writing(() => sys.rename(temp, path.join(parent, name)));
  } catch (error) {
    writing(() => sys.remove(temp));
    throw error;
  }
};

/**
 * `gate collect <request.json>`: the PR facts from git, written into a new directory (brief S0-2b3a, 4.1). `architecture` reads the base's
 * `architecture.json` as the other commands do (its content is for the next unit). Any failure ends the run with a fixed reason.
 */
export const collect = (file: string, io: Io, sys: Sys, architecture: () => void): void => {
  const given = readRequest(file, io);
  architecture();
  const place = outputPlace(sys, given.out);
  const past = history(sys, given.base, given.head);
  const { base, head, repository, pr } = given;
  const made = prFacts(sys, { base, head, repository, pr }, past);
  publish(sys, place.parent, place.name, outputText(made.facts));
  try {
    io.out(`gate collect: wrote facts.json (no scope: ${made.wellFormed ? "not built yet" : "the head has no well-formed record"})`);
  } catch {
    // the output is published; a closed standard output does not change the exit code
  }
};
