import { isBlock } from "../../shared/src/bindings.ts";
import type { Bindings } from "../../shared/src/bindings.ts";
import { namingOf } from "./input.ts";
import type { Role, Roles } from "./review-record.ts";

/** A cast of the bindings: whether it may be chosen, and who takes the four roles (the service and the model of each actor). */
export type Cast = { readonly state: "active" | "candidate"; readonly roles: Roles };

const ACTOR_OR_SERVICE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const LOWER = /^[a-z0-9][a-z0-9.-]*$/;
const CAST_KEYS = ["state", "planner", "implementer", "reviewer_a", "reviewer_b"];
const WORDS: Readonly<Record<string, readonly string[]>> = {
  guard_scan: ["before", "after"], guard_words: ["before", "after"], guard_refuse: ["before", "after"],
  guard_read: ["confirmed", "declared", "unconfirmed"], guard_texts: ["sender", "none"], git_identity: ["clone", "platform", "unconfirmed"],
  setup: ["environment", "script"], network: ["policy", "off"], inputs: ["any", "public-only"], start: ["session", "task"],
};
const SERVICE_KEYS = [...Object.keys(WORDS), "guard_read_model", "app"];

const NOBODY: Role = { service: "", model: "" };

type Block = Readonly<Record<string, string | boolean | readonly string[]>>;

const blockOf = (bindings: Bindings, key: string): Block | undefined => {
  const value = bindings[key];
  return value !== undefined && isBlock(value) ? value : undefined;
};

const formOf = (value: unknown, form: RegExp): string | undefined => (typeof value === "string" && form.test(value) ? value : undefined);

/** W3 and W4 of one service block: exactly the keys, in their forms, and where `after` and `declared` may stand (`declared` on any service with `start: "session"`). */
const serviceHolds = (service: Block): boolean => {
  const keysFit = Object.keys(service).every((key) => SERVICE_KEYS.includes(key));
  const wordsFit = Object.entries(WORDS).every(([key, words]) => typeof service[key] === "string" && words.includes(service[key]));
  const read = service["guard_read"];
  const model = service["guard_read_model"];
  const modelFits = model === undefined ? read === "unconfirmed" : formOf(model, LOWER) !== undefined;
  if (!keysFit || !wordsFit || !modelFits || formOf(service["app"], LOWER) === undefined) return false;
  const quiet = service["network"] === "off" && service["inputs"] === "public-only";
  const guards = ["guard_scan", "guard_words", "guard_refuse"].every((key) => service[key] !== "after" || quiet);
  return guards && (read !== "declared" || service["start"] === "session");
};

/** Whether the block has exactly the keys of a cast. */
const hasCastKeys = (cast: Block): boolean => {
  const keys = Object.keys(cast);
  return keys.every((k) => CAST_KEYS.includes(k)) && keys.length === CAST_KEYS.length;
};

/** The service and the model of each of the four actors, in the order of the names; undefined when an actor has no block, or a service or a model of a wrong form. */
const rolesOf = (bindings: Bindings, names: readonly (string | undefined)[]): [Role, Role, Role, Role] | undefined => {
  const actors = names.map((actor) => blockOf(bindings, `actor-${actor}`));
  const taken = actors.map((actor) => ({ service: formOf(actor?.["service"], ACTOR_OR_SERVICE), model: formOf(actor?.["model"], LOWER) }));
  if (taken.some((role) => role.service === undefined || role.model === undefined)) return undefined;
  const [planner = NOBODY, implementer = NOBODY, reviewerA = NOBODY, reviewerB = NOBODY] = taken.map(({ service = "", model = "" }) => ({ service, model }));
  return [planner, implementer, reviewerA, reviewerB];
};

/** Whether the service of the implementer has a git identity and a guard read that are not still unconfirmed, when the cast is active. */
const confirmed = (state: string, own: Block): boolean =>
  state !== "active" || (own["git_identity"] !== "unconfirmed" && own["guard_read"] !== "unconfirmed");

/** Whether every service block is there and holds, and the service of the implementer is confirmed when the cast is active. */
const servicesFit = (services: readonly (Block | undefined)[], state: string): boolean => {
  const [, own] = services;
  return own !== undefined && !services.some((service) => service === undefined || !serviceHolds(service)) && confirmed(state, own);
};

/** The cast of four actors under the given state: the actor blocks, the service blocks, W3 and W4, and C6 for the service of the implementer; `"malformed"` when any fails. */
const castFrom = (bindings: Bindings, state: "active" | "candidate", names: readonly (string | undefined)[]): Cast | "malformed" => {
  const taken = rolesOf(bindings, names);
  if (taken === undefined) return "malformed";
  const [planner, implementer, reviewerA, reviewerB] = taken;
  const used = [planner.service, implementer.service, reviewerA.service, reviewerB.service];
  const services = used.map((service) => blockOf(bindings, `service-${service}`));
  if (!servicesFit(services, state)) return "malformed";
  return { state, roles: { planner, implementer, "reviewer-a": reviewerA, "reviewer-b": reviewerB } };
};

/**
 * The cast `name` of the bindings (brief ST-31, 4.4; brief ST-51): `"absent"` when there is no block `cast-<name>`, `"malformed"` when
 * any of W1 to W5 fails, otherwise its state and the service and model of its four actors (the planner, the implementer and the two reviewers).
 * A cast is judged on its own blocks only. Reads nothing of the role blocks, of `request`, `mention` or `name`; throws and prints nothing.
 */
export const castOf = (bindings: Bindings, name: string): Cast | "absent" | "malformed" => {
  const key = `cast-${name}`;
  if (!(key in bindings)) return "absent";
  const cast = blockOf(bindings, key);
  if (cast === undefined) return "malformed";
  const state = cast["state"];
  const names = [cast["planner"], cast["implementer"], cast["reviewer_a"], cast["reviewer_b"]].map((value) => formOf(value, ACTOR_OR_SERVICE));
  if (!hasCastKeys(cast)) return "malformed";
  if ((state !== "active" && state !== "candidate") || names.includes(undefined)) return "malformed";
  return castFrom(bindings, state, names);
};

/**
 * The cast of a per-role naming (brief ST-107): the four actors it names, judged as an `active` cast is (the actor blocks, the service
 * blocks, W3 and W4, and C6 for the service of the implementer), but with no block `cast-<name>`. `"malformed"` for a value that is
 * not a naming, for an actor that has no block and for any block that is not well formed; never `"absent"`. Throws and prints nothing.
 */
export const castOfNaming = (bindings: Bindings, value: string): Cast | "malformed" => {
  const names = namingOf(value);
  return names === undefined ? "malformed" : castFrom(bindings, "active", names);
};
