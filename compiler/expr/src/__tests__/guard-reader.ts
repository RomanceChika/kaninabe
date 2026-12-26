import type { GuardData, GuardEnv, GuardValue, GuardValueKind } from "@kaninabe/contract/plan";
import type { SemanticCase, Truth } from "@kaninabe/expr";

/**
 * Reads guard data by the words of arch/v3/interfaces.md 4.1 alone: it is written without a look at `evaluate`, and knows no kind but `as`.
 * It holds the values of the cases only: a decimal here is told by `Number` after its whole units are cut off, and an instant by the clock text.
 */
type Rank = number | null;

const units = (text: string): bigint | null => {
  const [, sign, whole, fraction = ""] = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(text) ?? [];
  return whole === undefined ? null : BigInt(`${sign}${whole}${fraction.padEnd(40, "0")}`);
};
const micros = (text: string): bigint | null => {
  const [, clock, fraction = "", zone] = /^(?!0000)(\d{4}-\d\d-\d\dT(?!24)\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(Z|[+-](?:0\d|1[0-5]):\d\d)$/u.exec(text) ?? [];
  const at = Date.parse(`${clock}${zone}`);
  const isDay = clock !== undefined && !Number.isNaN(at) && new Date(`${clock}Z`).toISOString().startsWith(clock);
  return isDay ? BigInt(at) * 1000n + BigInt(fraction.padEnd(6, "0")) : null;
};
const exact = (a: bigint | null, b: bigint | null): Rank => (a === null || b === null ? null : Number(a > b) - Number(a < b));
const bytes = (a: string, b: string): number => Buffer.compare(Buffer.from(a), Buffer.from(b));

const rankOf = (a: GuardValue | undefined, b: GuardValue | undefined, as: GuardValueKind | undefined): Rank => {
  if (as === "decimal") return exact(units(String(a)), units(String(b)));
  if (as === "datetime") return exact(micros(String(a)), micros(String(b)));
  if (typeof a === "string" && typeof b === "string") return bytes(a, b);
  if (typeof a === "number" && typeof b === "number") return a - b;
  // A truth value has no literal of its own in the data: the words stand for it.
  return typeof a === "boolean" && ["true", "false"].includes(String(b)) ? Number(String(a) !== String(b)) : null;
};
const OPS: Readonly<Record<string, (rank: number) => boolean>> = { "==": (r) => r === 0, "!=": (r) => r !== 0, "<": (r) => r < 0, "<=": (r) => r <= 0, ">": (r) => r > 0, ">=": (r) => r >= 0 };
const told = (rank: Rank, op: string): Truth => {
  if (rank === null) return "unknown";
  return OPS[op]?.(rank) === true ? "true" : "false";
};
const joined = (a: Truth, b: Truth, strong: Truth): Truth => {
  if (a === strong || b === strong) return strong;
  return a === "unknown" ? a : b;
};

/** The values of a case as the run time has them: no list travels, and what the database said of a set stands under `<path> contains <ref>`. */
export const envOf = ({ valuation }: SemanticCase): GuardEnv => {
  const [set, ref] = [valuation["x.set"], valuation["y.v"]];
  const said = Array.isArray(set) && typeof ref === "string" ? set.includes(ref) : null;
  const plain = Object.entries(valuation).flatMap(([key, value]): (readonly [string, GuardValue])[] => (value === undefined || value === null || typeof value !== "object" ? [[key, value ?? null]] : []));
  return Object.fromEntries([...plain, ["x.set contains y.v", said]]);
};

export const readGuard = (data: GuardData, env: GuardEnv): Truth => {
  switch (data.kind) {
    case "and":
      return joined(readGuard(data.left, env), readGuard(data.right, env), "false");
    case "or":
      return joined(readGuard(data.left, env), readGuard(data.right, env), "true");
    case "not": {
      const inside = readGuard(data.operand, env);
      return inside === "unknown" ? inside : told(inside === "true" ? 1 : 0, "==");
    }
    case "compare":
      return told(rankOf(env[data.path], data.rhs.kind === "path" ? env[data.rhs.path] : data.rhs.value, data.as), data.op);
    case "in":
      return data.values.map((value) => told(rankOf(env[data.path], value, data.as), "==")).reduce((a, b) => joined(a, b, "true"));
    case "contains": {
      const said = env[`${data.path} contains ${data.ref}`];
      return typeof said === "boolean" ? told(said ? 0 : 1, "==") : "unknown";
    }
  }
};
