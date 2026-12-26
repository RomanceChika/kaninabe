import type { Rule, Scope } from "eslint";
import type { ArrowFunctionExpression, CallExpression, Expression, Node, TemplateLiteral } from "estree";
import { NAME } from "./text.ts";

/** The one function that puts quotes around a name. It is believed by its body, not by its name. */
export const QUOTED = `(name: string): string => \`"\${name.replaceAll('"', '""')}"\``;
/** Above this number of forms the text of one expression is not worked out any further. */
const MOST = 256;
const DEEPEST = 20;

/** The texts that a place in the source can become, or null when a part of it is not written there. */
type Texts = readonly string[] | null;
type Given = ReadonlyMap<Scope.Variable, Texts>;
interface Reading { readonly given: Given; readonly depth: number }

const times = (left: Texts, right: Texts): Texts => (left === null || right === null || left.length * right.length > MOST ? null : left.flatMap((one) => right.map((other) => one + other)));
const either = (left: Texts, right: Texts): Texts => {
  const all = new Set([...(left ?? []), ...(right ?? [])]);
  return left === null || right === null || all.size > MOST ? null : [...all];
};

/** The variable that a name stands for at its place, whatever other names of the file are spelled the same. */
export const variableOf = (context: Rule.RuleContext, node: Node): Scope.Variable | null => {
  if (node.type !== "Identifier") return null;
  for (let scope: Scope.Scope | null = context.sourceCode.getScope(node); scope !== null; scope = scope.upper) {
    const found = scope.set.get(node.name);
    if (found) return found;
  }
  return null;
};

/** The value of a name that is declared once, with `const`, as this one name. */
export const constantOf = (variable: Scope.Variable | null): Expression | null => {
  const [definition, ...others] = variable?.defs ?? [];
  if (definition?.type !== "Variable" || others.length > 0 || definition.parent.kind !== "const" || definition.node.id.type !== "Identifier") return null;
  return definition.node.init ?? null;
};

const memberName = (node: Node): string | null => (node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier" ? node.property.name : null);

/** Whether a name keeps the value it was given: nothing in the file writes to it again. */
export const isKept = (variable: Scope.Variable): boolean => variable.references.every((reference) => !reference.isWrite() || reference.init === true);

/** The second parameter of a function that is given to `map`: the place in the list, which is a number. */
const isPlace = (context: Rule.RuleContext, variable: Scope.Variable): boolean => {
  const [definition] = variable.defs;
  if (definition?.type !== "Parameter" || definition.node.type !== "ArrowFunctionExpression" || !isKept(variable)) return false;
  const parent = context.sourceCode.getAncestors(definition.node).at(-1);
  return definition.node.params[1] === definition.name && parent?.type === "CallExpression" && memberName(parent.callee) === "map" && parent.arguments[0] === definition.node;
};

export class Written {
  readonly #context: Rule.RuleContext;
  constructor(context: Rule.RuleContext) { this.#context = context; }

  /** The texts of an expression of the closed list of forms, and null for every other one. */
  textsOf(node: Node, reading: Reading = { given: new Map(), depth: 0 }): Texts {
    if (reading.depth > DEEPEST) return null;
    switch (node.type) {
      case "Literal":
        return typeof node.value === "string" || typeof node.value === "number" ? [String(node.value)] : null;
      case "TemplateLiteral":
        return this.#ofTemplate(node, reading);
      case "ConditionalExpression":
        return either(this.textsOf(node.consequent, reading), this.textsOf(node.alternate, reading));
      case "BinaryExpression":
        return node.operator === "+" ? times(this.textsOf(node.left, reading), this.textsOf(node.right, reading)) : null;
      case "Identifier":
        return this.#ofName(node, reading);
      case "CallExpression":
        return this.#ofCall(node, reading);
      default:
        return null;
    }
  }

  #ofTemplate(node: TemplateLiteral, reading: Reading): Texts {
    return node.quasis.reduce<Texts>((before, quasi, index) => {
      const gap = node.expressions[index];
      const text = times(before, [quasi.value.cooked ?? ""]);
      return gap === undefined ? text : times(text, this.textsOf(gap, reading));
    }, [""]);
  }

  #ofName(node: Node, reading: Reading): Texts {
    const variable = variableOf(this.#context, node);
    if (variable === null) return null;
    const given = reading.given.get(variable);
    if (given !== undefined) return given;
    if (isPlace(this.#context, variable)) return ["0"];
    const value = constantOf(variable);
    return value === null ? null : this.textsOf(value, { given: new Map(), depth: reading.depth + 1 });
  }

  #isQuoted(node: Node): boolean {
    const value = constantOf(variableOf(this.#context, node));
    return value !== null && this.#context.sourceCode.getText(value) === QUOTED;
  }

  #ofCall(node: CallExpression, reading: Reading): Texts {
    const { callee } = node;
    if (this.#isQuoted(callee)) return [NAME];
    if (callee.type === "MemberExpression") return memberName(callee) === "join" ? this.#ofJoin(callee.object, node.arguments[0], reading) : null;
    const [first] = node.arguments;
    return first !== undefined && this.#isString(callee) ? this.textsOf(first, reading) : this.#ofHelper(node, reading);
  }

  /** The `String` of the language, and not a function of this file with that name. */
  #isString(node: Node): boolean {
    return node.type === "Identifier" && node.name === "String" && variableOf(this.#context, node)?.defs.length === 0;
  }

  /** A function of this file with one expression as its body: what it is given is as good as the argument is. */
  #ofHelper(node: CallExpression, reading: Reading): Texts {
    const made = constantOf(variableOf(this.#context, node.callee));
    if (made?.type !== "ArrowFunctionExpression") return null;
    const given = new Map<Scope.Variable, Texts>();
    const variables = this.#context.sourceCode.getDeclaredVariables(made);
    made.params.forEach((parameter, index) => {
      const variable = variables.find((one) => one.identifiers.some((name) => name === parameter));
      const argument = node.arguments[index];
      if (variable) given.set(variable, argument === undefined ? null : this.textsOf(argument, reading));
    });
    return this.#ofBody(made, { given, depth: reading.depth + 1 });
  }

  #ofBody(fn: ArrowFunctionExpression, reading: Reading): Texts {
    return fn.body.type === "BlockStatement" ? null : this.textsOf(fn.body, reading);
  }

  /** `list.map(each).join(between)`: nothing, one piece, or pieces with the text between them. */
  #ofJoin(list: Node, between: Node | undefined, reading: Reading): Texts {
    if (between === undefined || list.type !== "CallExpression" || memberName(list.callee) !== "map") return null;
    const [each] = list.arguments;
    if (each === undefined) return null;
    const piece = each.type === "ArrowFunctionExpression" ? this.#ofBody(each, reading) : this.#isQuoted(each) ? [NAME] : null;
    return either([""], either(piece, times(times(piece, this.textsOf(between, reading)), piece)));
  }
}
