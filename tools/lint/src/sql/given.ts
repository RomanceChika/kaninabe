import type { Rule, Scope } from "eslint";
import type { CallExpression, Node } from "estree";
import { isKept, variableOf } from "./written.ts";

/** The names of the functions that send a statement. */
export const SENDS = new Set(["exec", "query"]);
/** The calls that give the same things of a list back, in another order or fewer of them. */
const SAME_THINGS = new Set(["filter", "slice", "sort", "toReversed", "toSorted"]);

/** Whether an expression holds what the file was given and nothing that the file made. */
export class Given {
  readonly #context: Rule.RuleContext;
  constructor(context: Rule.RuleContext) { this.#context = context; }

  isGiven(node: Node): boolean {
    if (node.type === "MemberExpression") return this.isGiven(node.object);
    if (node.type === "ArrayExpression") return node.elements.every((one) => one?.type === "SpreadElement" && this.isGiven(one.argument));
    if (node.type === "CallExpression") return this.#isSameList(node);
    const variable = variableOf(this.#context, node);
    return variable !== null && isKept(variable) && variable.defs.length === 1 && variable.defs.every((definition) => this.#comesIn(variable, definition));
  }

  #isSameList({ callee }: CallExpression): boolean {
    return callee.type === "MemberExpression" && callee.property.type === "Identifier" && SAME_THINGS.has(callee.property.name) && this.isGiven(callee.object);
  }

  /** A parameter, or the variable of a `for … of` over something given, without a value of its own: a default value is one more write. */
  #comesIn(variable: Scope.Variable, definition: Scope.Definition): boolean {
    if (definition.type === "Parameter") return !variable.references.some((reference) => reference.isWrite()) && this.#isForOthers(definition.node);
    if (definition.type !== "Variable" || variable.references.filter((reference) => reference.isWrite()).length !== 1) return false;
    const loop = this.#context.sourceCode.getAncestors(definition.parent).at(-1);
    return loop?.type === "ForOfStatement" && loop.left === definition.parent && this.isGiven(loop.right);
  }

  /** Whether what the function gets comes from outside the file: it is the `exec` or the `query` of an object, or it has a name that the file never uses. A callback, a method and a function that the file calls get what the file makes. */
  #isForOthers(fn: Node): boolean {
    const { sourceCode } = this.#context;
    const holder = sourceCode.getAncestors(fn).at(-1);
    if (holder?.type === "Property") return holder.key.type === "Identifier" && SENDS.has(holder.key.name);
    const named = fn.type === "FunctionDeclaration" ? fn : holder?.type === "VariableDeclarator" ? holder : null;
    const [variable] = named === null ? [] : sourceCode.getDeclaredVariables(named);
    return variable !== undefined && variable.references.every((reference) => reference.init === true);
  }
}
