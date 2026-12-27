// Internal to the runtime: whether this version can judge every condition of a step by the facts that the plan names.
// What the engine finds unknown for everybody would look like a refusal of the business, and what it compares in another way than the database would permit too much.
import type { GuardData, RunRead, RunStep, SqlScalarType, StepRules } from "@kaninabe/contract/plan";
import { instantOf } from "../engine/instant.ts";
import { hasForm } from "./facts.ts";

type Transition = Extract<StepRules, { kind: "transition" }>;
type Compare = Extract<GuardData, { kind: "compare" }>;
type Literal = string | number;
type ConditionFault = "a condition that is not judged yet" | "a condition on a fact that the plan does not name";
type TypeOf = (variable: string) => SqlScalarType | undefined;

/** How values of a type are compared: the types that go together, what the condition has to say of them, the operators, and the literals. */
interface Way {
  readonly family: string;
  readonly as?: Compare["as"];
  readonly ops: readonly string[];
  readonly takes: (literal: Literal) => boolean;
}
const SAME: readonly Compare["op"][] = ["==", "!="];
const ORDERED: readonly Compare["op"][] = [...SAME, "<", "<=", ">", ">="];
/** `null`: not compared yet. A decimal comes as a text, and its order is not that of texts. */
const WAYS: Readonly<Record<SqlScalarType, Way | null>> = {
  uuid: { family: "uuid", ops: SAME, takes: (literal) => hasForm("uuid", literal) },
  text: { family: "text", ops: ORDERED, takes: (literal) => typeof literal === "string" },
  boolean: { family: "boolean", ops: SAME, takes: (literal) => literal === "true" || literal === "false" },
  integer: { family: "number", ops: ORDERED, takes: (literal) => hasForm("integer", literal) },
  bigint: { family: "number", ops: ORDERED, takes: (literal) => hasForm("bigint", literal) },
  numeric: null,
  date: { family: "date", ops: ORDERED, takes: (literal) => hasForm("date", literal) },
  "timestamp with time zone": { family: "instant", as: "datetime", ops: ORDERED, takes: (literal) => typeof literal === "string" && instantOf(literal) !== null },
  jsonb: null,
};

/** `other`: the path of the other side, for a literal the same path. The caller always names it: one that a plan lost is no name of a fact. */
const comparisonFault = ({ path, other, as, ops, literals }: { readonly path: string; readonly other: string; readonly as: Compare["as"]; readonly ops: readonly string[]; readonly literals: readonly Literal[] }, typeOf: TypeOf): ConditionFault | undefined => {
  const [left, right] = [typeOf(path), typeOf(other)];
  if (left === undefined || right === undefined) return "a condition on a fact that the plan does not name";
  const way = WAYS[left];
  const isJudged = way !== null && WAYS[right]?.family === way.family && as === way.as && ops.every((op) => way.ops.includes(op)) && literals.every(way.takes);
  return isJudged ? undefined : "a condition that is not judged yet";
};

const compareFault = ({ path, as, op, rhs }: Compare, typeOf: TypeOf): ConditionFault | undefined => {
  if (rhs.kind === "literal") return comparisonFault({ path, other: path, as, ops: [op], literals: [rhs.value] }, typeOf);
  return rhs.kind === "path" ? comparisonFault({ path, other: rhs.path, as, ops: [op], literals: [] }, typeOf) : unlisted(rhs);
};

/** Compiles only while every kind has a case before it. */
const unlisted = (_node: never): ConditionFault => "a condition that is not judged yet";

const faultOf = (node: GuardData, typeOf: TypeOf): ConditionFault | undefined => {
  switch (node.kind) {
    case "and":
    case "or":
      return faultOf(node.left, typeOf) ?? faultOf(node.right, typeOf);
    case "not":
      return faultOf(node.operand, typeOf);
    case "compare":
      return compareFault(node, typeOf);
    case "in":
      return node.values.length === 0 ? "a condition that is not judged yet" : comparisonFault({ path: node.path, other: node.path, as: node.as, ops: ["=="], literals: node.values }, typeOf);
    case "contains":
      return "a condition that is not judged yet";
    default:
      return unlisted(node);
  }
};

/** The names of the clock and of the actor. In a condition they mean nothing else, also where the target has a column of that name. */
const OWN_NAMES: readonly string[] = ["now", "actor.id"];

/** The type of what a fact is taken from, when the name of the fact says the same source. Nothing is judged by a fact under the name of another. */
const typeOfFact = ({ alias }: RunStep, { types }: RunRead, { variable, source }: RunStep["guardFacts"][number]): SqlScalarType | undefined => {
  if (source.kind === "now") return variable === "now" ? "timestamp with time zone" : undefined;
  if (source.kind === "actor") return variable === "actor.id" ? "uuid" : undefined;
  if (source.kind !== "external") return undefined;
  const column = source.ref.slice(alias.length + 1);
  return !OWN_NAMES.includes(variable) && (variable === source.ref || variable === column) ? types[column] : undefined;
};

/** Whether a condition is there. One that was lost on the way, with only its text left or nothing in its place, is no permission. */
const isWritten = (condition: unknown): condition is GuardData => typeof condition === "object" && condition !== null;

/** What is wrong with the facts, and with the conditions of this event and of who may see the target. */
export function conditionFault(step: RunStep, read: RunRead, { machine, event }: Transition): ConditionFault | "a fact that is named twice" | "a fact under the name of another" | undefined {
  const named = new Map(step.guardFacts.map((fact) => [fact.variable, typeOfFact(step, read, fact)]));
  if (named.size !== step.guardFacts.length) return "a fact that is named twice";
  if ([...named.values()].includes(undefined)) return "a fact under the name of another";
  const guards = machine.transitions.filter((row) => row.event === event).flatMap(({ guard, guardSource }) => (guard === undefined && guardSource === undefined ? [] : [guard]));
  const conditions = [...guards, ...step.visibleTo.flatMap(({ when }) => (when === null ? [] : [when]))];
  return conditions.map((one) => (isWritten(one) ? faultOf(one, (variable) => named.get(variable)) : "a condition that is not judged yet")).find((fault) => fault !== undefined);
}
