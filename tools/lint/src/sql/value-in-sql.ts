import type { Rule } from "eslint";
import type { CallExpression, Expression, MemberExpression, Node, TemplateLiteral } from "estree";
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
const isSendName = (node: Node): boolean => (node.type === "Identifier" && SENDS.has(node.name)) || (node.type === "AssignmentPattern" && isSendName(node.left)) || isSend(node);
const isRegExp = (node: Node | null): boolean => node?.type === "Literal" && "regex" in node;

const isBorrowed = (node: Node, parent: Node): boolean => parent.type === "MemberExpression" && parent.object === node && BORROWS.has(keyOf(parent) ?? "");
/** Whether the parent keeps the member under a name that no send is known by. */
const isRenamed = (node: Node, parent: Node): boolean => {
  if (parent.type === "VariableDeclarator") return !isSendName(parent.id);
  if (parent.type === "AssignmentExpression") return parent.right === node && !isSendName(parent.left);
  return parent.type === "Property" && parent.value === node && !isSendName(parent.key);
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
    const judge = (node: CallExpression): void => {
      const [first] = node.arguments;
      if (first !== undefined && !isHandedOn(first) && !isWritten(first)) report(first);
    };
    /** A template or a sum outside a send that reads as a statement: it is judged where it is made. */
    const judgeKept = (node: Expression & Rule.NodeParentExtension, head: string): void => {
      if (STATEMENT.test(head) && !isWritten(node)) report(node);
    };
    const shape = (node: TemplateLiteral): string => node.quasis.map((quasi) => quasi.value.raw).join("x");
    const sum = (node: Node): string => (node.type === "BinaryExpression" ? `${sum(node.left)}${sum(node.right)}` : node.type === "TemplateLiteral" ? shape(node) : node.type === "Literal" ? String(node.value) : "x");
    return {
      CallExpression: (node) => {
        const { callee } = node;
        if (callee.type === "Identifier" ? SENDS.has(callee.name) : isSend(callee) && !isExpression(callee.object)) judge(node);
      },
      MemberExpression: (node) => {
        if (!isSend(node) || isExpression(node.object)) return;
        if (isBorrowed(node, node.parent) || isRenamed(node, node.parent)) report(node);
      },
      "ObjectPattern > Property": (node: Rule.Node) => {
        if (node.type === "Property" && isSendName(node.key) && !isSendName(node.value)) report(node);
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
