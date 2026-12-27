import type { ActorPolicy, GuardValue, PlanSet, RunPlan, RunStep, SystemEntry } from "@kaninabe/contract/plan";
import type { Actor } from "@kaninabe/runtime/actor";

export const ANN = "0a1b2c3d-0000-4000-8000-00000000000a";
export const BOB = "0a1b2c3d-0000-4000-8000-00000000000b";

/** Ids of every kind: the version and the variant of a uuid are not checked, because PostgreSQL does not check them. */
export const IDS: readonly string[] = [
  ANN, "019b5b3e-7c00-7abc-8def-0123456789ab", "c232ab00-9414-11ec-b3c8-9f6bdeced846",
  "00000000-0000-0000-0000-000000000000", "ffffffff-ffff-ffff-ffff-ffffffffffff",
];

/** A library: a chief is a librarian too, and a librarian counts only while employed. */
export const roles: PlanSet["roles"] = {
  implications: { member: ["member"], librarian: ["librarian"], chief: ["chief", "librarian"] },
  gates: { member: [], librarian: [{ field: "employed" }], chief: [{ field: "employed" }, { field: "branch", values: ["north", "south"] }] },
  authenticated: { role: "member", condition: { field: "status", values: ["active"] } },
  claims: [
    { role: "librarian", condition: { field: "is_librarian" } },
    { role: "chief", condition: { field: "rank", values: ["chief", "head"] } },
  ],
};

export const claims = (changed: Readonly<Record<string, GuardValue>> = {}): Readonly<Record<string, GuardValue>> => ({
  status: "active",
  is_librarian: false,
  rank: null,
  employed: true,
  branch: "north",
  ...changed,
});

export const policy: ActorPolicy = { actorTable: "people", keyColumn: "id", sessionFields: ["status", "is_librarian"], erased: null };

export const nightly: SystemEntry = { id: "overdue", kind: "job", operations: ["loan.remind", "loan.close"] };

const step: RunStep = {
  op: "loan.return_item",
  alias: "loan",
  label: "return",
  aggregate: "loan",
  repeat: false,
  self: false,
  rules: { kind: "delete", table: { entity: "loan", rules: [] } },
  visibleTo: [],
  guardFacts: [],
  roleFacts: [],
  claimFacts: [],
  unresolvableRoles: [],
  inputKeys: [],
};

export const planWith = (changed: Partial<RunStep>, first: Partial<RunStep> = {}): RunPlan => ({
  id: "loan.return_item",
  label: "return",
  entry: "human",
  rpc: "loan_return_item",
  call: { kind: "composite" },
  reads: [],
  expectedKeys: [],
  steps: [{ ...step, ...first }, { ...step, ...changed }],
  invariantHooks: [],
  computes: [],
  result: { entity: "loan", idFrom: { kind: "idempotency" }, state: null },
  attributes: { destructive: false, bulk: false },
});

const places = Array.from({ length: ANN.length + 1 }, (_place, at) => at);
const without = (at: number): string => ANN.slice(0, at) + ANN.slice(at + 1);
const withSign = (text: string, at: number, sign: string): string => text.slice(0, at) + sign + text.slice(at);
const hyphens = places.filter((at) => ANN[at] === "-");
/** The groups of the id, joined with a hyphen at the places whose bit is set. */
const joined = (bits: number): string => ANN.split("-").reduce((text, group, at) => text + (((bits >> (at - 1)) & 1) === 1 ? "-" : "") + group);

/** Texts that are near an id, or that a reader could turn into one: a sign less, a digit or a hyphen more, a hyphen elsewhere, some hyphens gone, and another sign at every place. PostgreSQL takes several of them for the same person. */
export const NO_IDS: readonly string[] = [
  "", "ann", ANN.toUpperCase(), ` ${ANN}`, `${ANN}\n`, `{${ANN}}`, ANN.replaceAll("-", "").replaceAll(/(.{4})(?=.)/gu, "$1-"),
  ANN.replace("0a", "0g"), ANN.replace("0a", "0\u0430"), ANN.replace("0a", "\uff10a"), ANN.replace("-", "\u2010"),
  ...Array.from({ length: 15 }, (_subset, bits) => joined(bits)),
  ...places.slice(0, -1).map(without),
  ...places.slice(0, -1).flatMap((at) => ["g", "_", "A"].map((sign) => withSign(without(at), at, sign))),
  ...places.flatMap((at) => [withSign(ANN, at, "0"), withSign(ANN, at, "-")]),
  ...hyphens.flatMap((from) => places.slice(0, -1).map((at) => withSign(without(from), at, "-"))),
  ANN.replace("-8000", ""), ANN.replace("-8000", "-8000-8000"),
].filter((text, at, all) => text !== ANN && all.indexOf(text) === at);

/** What is made from an actor, or beside one, and is no actor. */
export const COPIES: readonly (readonly [string, (actor: Actor) => unknown])[] = [
  ["a spread", (actor) => ({ ...actor })],
  ["a frozen spread", (actor) => Object.freeze({ ...actor })],
  ["a spread with other claims", (actor) => ({ ...actor, claims: claims({ is_librarian: true }) })],
  ["a deep copy", (actor) => structuredClone(actor)],
  ["a JSON round trip", (actor) => JSON.parse(JSON.stringify(actor))],
  ["an object that inherits", (actor) => Object.create(actor)],
  ["a proxy", (actor) => new Proxy(actor, {})],
  ["an object made by hand", () => ({ kind: "human", id: BOB, claims: claims(), assurance: "multi" })],
  ["a frozen object made by hand", () => Object.freeze({ kind: "human", id: BOB, claims: null, assurance: "multi" })],
  ["null", () => null],
];

/** The value under a type that it does not have, as a caller without types would hand it in. */
export const untyped = <T>(value: unknown): T => Object.assign({ value }, JSON.parse("{}")).value;
