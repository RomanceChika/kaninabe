import { gitReader } from "../git-read/reader.ts";
import { z } from "zod";
import { pathTableOf } from "../../../shared/src/path-class.ts";
import type { Architecture } from "../../../shared/src/schemas.ts";
import { factsSchema } from "../facts.ts";
import type { Facts } from "../facts.ts";
import { scopeInputSchema } from "../input.ts";
import { CARRY_LIST, carryListSchema } from "../carry/list.ts";
import { jsonOf } from "../read-json.ts";
import { stop } from "../load-facts.ts";
import type { Io } from "../main.ts";
import { sha } from "../record.ts";
import { outputPlace } from "./checkout.ts";
import { prFacts } from "./facts.ts";
import { history } from "./history.ts";
import { REASONS } from "./reasons.ts";
import { scopeOf } from "./scope.ts";
import type { Sys } from "./sys.ts";
import path from "node:path";

const request = z.strictObject({
  base: sha,
  head: sha,
  repository: factsSchema.shape.repository,
  pr: factsSchema.shape.pr,
  out: z.string().min(1),
  /** Whether the pull request is a draft (ST-116). Only `gate judge` uses it; it is not in the facts. */
  draft: z.boolean().optional(),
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

/** The facts checked against their schema before anything is written (a failure here is a defect of collect). */
const checkedFacts = (facts: unknown): Facts => {
  const checked = factsSchema.safeParse(facts);
  return checked.success ? checked.data : stop(REASONS.invalidOutput);
};

const render = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

/** The text of the facts file. */
export const outputText = (facts: unknown): string => render(checkedFacts(facts));

/** The text of the scope file: the scope checked against the scope input schema before anything is written. */
export const scopeText = (scope: unknown): string => {
  const checked = scopeInputSchema.safeParse(scope);
  return checked.success ? render(checked.data) : stop(REASONS.invalidOutput);
};

/** One step that writes into the output parent: any failure is the one fixed reason. */
const writing = <T>(step: () => T): T => {
  try {
    return step();
  } catch {
    return stop(REASONS.outWrite);
  }
};

/** The temporary directory is renamed to `name` as the last step, with the files in it; on any failure it is removed and `name` is not made. */
const publish = (sys: Sys, parent: string, name: string, files: Readonly<Record<string, string>>): void => {
  const temp = writing(() => sys.makeTemp(parent));
  try {
    for (const [file, text] of Object.entries(files)) writing(() => sys.write(path.join(temp, file), text));
    writing(() => sys.rename(temp, path.join(parent, name)));
  } catch (error) {
    writing(() => sys.remove(temp));
    throw error;
  }
};

/** What a run of `collect` made: the real path of the directory it wrote, and whether `scope.json` is in it. */
export interface Made {
  readonly dir: string;
  readonly scope: boolean;
  /** The request said the pull request is a draft. Absent when it did not say so, or said it is not. */
  readonly draft?: true;
}

/**
 * `gate collect <request.json>`: the PR facts from git, and the scope input when the head has a well-formed record, written into a new directory
 * (briefs S0-2b3a, 4.1, and S0-2b3b, 4.1). `architecture` reads the base's `architecture.json` as the other commands do. Any failure ends the run with a fixed reason.
 */
export const collect = (file: string, io: Io, sys: Sys, architecture: () => Architecture, git = gitReader(sys)): Made => {
  const given = readRequest(file, io);
  const table = pathTableOf(architecture());
  const place = outputPlace(sys, given.out, git);
  const past = history(sys, given.base, given.head, git);
  const { base, head, repository, pr } = given;
  const made = prFacts(sys, { base, head, repository, pr }, past, git);
  const facts = checkedFacts(made.facts);
  const scope = made.record === undefined ? undefined : scopeText(scopeOf(sys, { facts, record: made.record, briefText: made.briefText, read: made.read, table, ...(made.record.kind === "carry" ? { carryList: carryListSchema.parse(jsonOf(io, CARRY_LIST)) } : {}) }, git));
  publish(sys, place.parent, place.name, { "facts.json": outputText(facts), ...(scope === undefined ? {} : { "scope.json": scope }) });
  try {
    io.out(scope === undefined ? "gate collect: wrote facts.json (no scope: the head has no well-formed record)" : "gate collect: wrote facts.json and scope.json");
  } catch {
    // the output is published; a closed standard output does not change the exit code
  }
  return { dir: path.join(place.parent, place.name), scope: scope !== undefined, ...(given.draft === true ? { draft: true } : {}) };
};
