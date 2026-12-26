import type { Rule } from "eslint";
import type { Expression, MemberExpression, Node, TemplateLiteral } from "estree";
import { REPORTING, problem } from "../report.ts";
import { Given, SENDS } from "./given.ts";
import { handedOn } from "./handed-on.table.ts";
import { isIn, SQL_FOLDER } from "./place.ts";
import { namesStandFree } from "./text.ts";
import { Written, constantOf, variableOf } from "./written.ts";

/** The ways to take a function of a member without calling it there. */
const BORROWS = new Set(["call", "apply", "bind"]);
/** How a text reads that is a statement and not a sentence: it begins with one of the first words, and one of the second words or a call comes later. */
const STATEMENT = /^\s*(?:select|insert|update|delete|merge|values|create|alter|drop|grant|revoke|truncate|lock|set|do|call|begin|comment|copy|with)\b[\s\S]*(?:\s(?:from|into|function|table|set|on|database|role|schema|policy|trigger|index|view|extension)\b|\w ?\()/i;

const keyOf = (node: MemberExpression): string | null => {
  if (!node.computed && "name" in node.property) return node.property.name;
  if (node.property.type === "TemplateLiteral") return node.property.quasis.map((quasi) => quasi.value.raw).join("");
  return node.property.type === "Literal" ? String(node.property.value) : null;
};
const isSend = (node: Node): node is MemberExpression => node.type === "MemberExpression" && SENDS.has(keyOf(node) ?? "");
const isSendName = (node: Node): boolean => ((node.type === "Identifier" || node.type === "PrivateIdentifier") && SENDS.has(node.name)) || (node.type === "Literal" && SENDS.has(String(node.value))) || (node.type === "AssignmentPattern" && isSendName(node.left)) || isSend(node);
const isRegExp = (node: Node | null): boolean => node?.type === "Literal" && "regex" in node;

/** What stands around an expression and hands the same thing on. */
const WRAPS = new Set<string>(["ChainExpression", "TSNonNullExpression", "TSAsExpression", "TSSatisfiesExpression", "TSTypeAssertion", "TSInstantiationExpression", "SequenceExpression"]);
/** Every node but the root, which has no parent. */
type Inner = Exclude<Rule.Node, { type: "Program" }>;
const isAround = (parent: Rule.Node, node: Inner): parent is Inner => {
  if (parent.type === "ConditionalExpression") return parent.test !== node;
  return parent.type === "LogicalExpression" ? parent.operator !== "&&" || parent.right === node : WRAPS.has(parent.type);
};
/** The outermost expression that can still be the same function: `(db?.exec)`, `db.exec!`, `a ?? db.exec`. */
const heldBy = (node: Inner): Inner => (isAround(node.parent, node) ? heldBy(node.parent) : node);

const isBorrowed = (node: Node, parent: Node): boolean => parent.type === "MemberExpression" && parent.object === node && BORROWS.has(keyOf(parent) ?? "");
/** Whether what a send is given to keeps its name, or takes a member out of it and not the function. */
const keepsName = (node: Node): boolean => isSendName(node) || node.type === "ObjectPattern" || node.type === "ArrayPattern" || (node.type === "AssignmentPattern" && keepsName(node.left));
/** What has a key and a value: a member of an object or of a class. */
const HOLDERS = new Set<string>(["Property", "PropertyDefinition", "AccessorProperty"]);
/** Whether the parent keeps the member under a name that no send is known by. */
const isRenamed = (node: Node, parent: Node): boolean => {
  if (parent.type === "VariableDeclarator") return !keepsName(parent.id);
  if (parent.type === "AssignmentExpression" || parent.type === "AssignmentPattern") return parent.right === node && !keepsName(parent.left);
  return HOLDERS.has(parent.type) && "value" in parent && parent.value === node && "key" in parent && !isSendName(parent.key);
};

export const valueInSql: Rule.RuleModule = {
  meta: { type: "problem", schema: [], ...REPORTING },
  create: (context) => {
    const [written, given] = [new Written(context), new Given(context)];
    const textOf = (node: Node): string => context.sourceCode.getText(node);
    const isWritten = (node: Node): boolean => written.textsOf(node)?.every(namesStandFree) === true;
    const isExpression = (node: Node): boolean => isRegExp(node) || isRegExp(constantOf(variableOf(context, node)));
    const report = (node: Node): void => context.report({ node, ...problem(`${textOf(node).slice(0, 80)}: a statement holds only what is written in the source, quoted names and numbers of parameters; send a value as a parameter`) });

    const isHandedOn = (node: Node): boolean => handedOn.some((row) => isIn(context.filename, row.file) && textOf(node) === row.text) && given.isGiven(node);
    /** A call of what was found, whatever stands around it. */
    const judge = (held: Inner): void => {
      const [first] = held.parent.type === "CallExpression" && held.parent.callee === held ? held.parent.arguments : [];
      if (first !== undefined && !isHandedOn(first) && !isWritten(first)) report(first);
    };
    /** A template or a sum outside a send that reads as a statement: it is judged where it is made. */
    const judgeKept = (node: Expression & Rule.NodeParentExtension, head: string): void => {
      if (STATEMENT.test(head) && !isWritten(node)) report(node);
    };
    const shape = (node: TemplateLiteral): string => node.quasis.map((quasi) => quasi.value.raw).join("x");
    const sum = (node: Node): string => (node.type === "BinaryExpression" ? `${sum(node.left)}${sum(node.right)}` : node.type === "TemplateLiteral" ? shape(node) : node.type === "Literal" ? String(node.value) : "x");
    return {
      Identifier: (node) => {
        if (SENDS.has(node.name)) judge(heldBy(node));
      },
      MemberExpression: (node) => {
        if (!isSend(node) || isExpression(node.object)) return;
        const held = heldBy(node);
        judge(held);
        if (isBorrowed(held, held.parent) || isRenamed(held, held.parent)) report(node);
      },
      "ObjectPattern > Property": (node: Rule.Node) => {
        if (node.type === "Property" && isSendName(node.key) && !keepsName(node.value)) report(node);
      },
      TemplateLiteral: (node) => {
        const isTagged = node.parent.type === "TaggedTemplateExpression" && node.parent.tag.type === "Identifier" && isIn(context.filename, SQL_FOLDER);
        if (!isTagged && node.parent.type !== "BinaryExpression") judgeKept(node, shape(node));
      },
      BinaryExpression: (node) => {
        if (node.operator === "+" && node.parent.type !== "BinaryExpression") judgeKept(node, sum(node));
      },
    };
  },
};
