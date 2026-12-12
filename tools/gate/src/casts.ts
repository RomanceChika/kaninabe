import { isBlock } from "../../shared/src/bindings.ts";
import type { Bindings } from "../../shared/src/bindings.ts";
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

type Block = Readonly<Record<string, string | boolean | readonly string[]>>;

const blockOf = (bindings: Bindings, key: string): Block | undefined => {
  const value = bindings[key];
  return value !== undefined && isBlock(value) ? value : undefined;
};

const formOf = (value: unknown, form: RegExp): string | undefined => (typeof value === "string" && form.test(value) ? value : undefined);

/** W3 and W4 of one service block: exactly the keys, in their forms, and where `after` and `declared` may stand. */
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

/**
 * The cast `name` of the bindings (brief ST-31, 4.4): `"absent"` when there is no block `cast-<name>`, `"malformed"` when
 * any of W1 to W6 fails, otherwise its state and the service and model of its four actors (the planner, the implementer and the two reviewers). Reads nothing of the role
 * blocks, of `request`, `mention` or `name`; throws and prints nothing.
 */
export const castOf = (bindings: Bindings, name: string): Cast | "absent" | "malformed" => {
  const key = `cast-${name}`;
  if (!(key in bindings)) return "absent";
  const cast = blockOf(bindings, key);
  if (cast === undefined) return "malformed";
  const state = cast["state"];
  const names = [cast["planner"], cast["implementer"], cast["reviewer_a"], cast["reviewer_b"]].map((value) => formOf(value, ACTOR_OR_SERVICE));
  if (!Object.keys(cast).every((k) => CAST_KEYS.includes(k)) || Object.keys(cast).length !== CAST_KEYS.length) return "malformed";
  if ((state !== "active" && state !== "candidate") || names.includes(undefined)) return "malformed";
  const actors = names.map((actor) => blockOf(bindings, `actor-${actor}`));
  const taken = actors.map((actor) => ({ service: formOf(actor?.["service"], ACTOR_OR_SERVICE), model: formOf(actor?.["model"], LOWER) }));
  if (taken.some((role) => role.service === undefined || role.model === undefined)) return "malformed";
  const [planner, implementer, reviewerA, reviewerB] = taken as [Role, Role, Role, Role];
  const used = [planner.service, implementer.service, reviewerA.service, reviewerB.service];
  const services = used.map((service) => blockOf(bindings, `service-${service}`));
  if (services.some((service) => service === undefined || !serviceHolds(service))) return "malformed";
  const own = services[1] as Block;
  if (state === "active" && (own["git_identity"] === "unconfirmed" || !(own["guard_read"] === "confirmed" || (own["guard_read"] === "declared" && name === "default")))) return "malformed";
  const allowed = allowedDeclared(bindings, name, implementer.service);
  const declared = used.filter((service, index) => (services[index] as Block)["guard_read"] === "declared");
  if (allowed === undefined || declared.some((service) => service !== allowed)) return "malformed";
  return { state, roles: { planner, implementer, "reviewer-a": reviewerA, "reviewer-b": reviewerB } };
};

/** W6: the one service where `declared` may stand, the implementer's service of `cast-default`; undefined when that cast cannot be relied on. */
const allowedDeclared = (bindings: Bindings, name: string, ownImplementerService: string): string | undefined => {
  if (name === "default") return ownImplementerService;
  const base = castOf(bindings, "default");
  return typeof base === "string" || base.state !== "active" ? undefined : base.roles.implementer.service;
};
