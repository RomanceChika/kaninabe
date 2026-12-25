import type { Rule } from "eslint";
import type { Node } from "estree";
import { REPORTING, problem } from "./report.ts";

const DATA_FILE = /\.(table|schema)\.ts$/;
const ALLOWED = new Set(["ImportDeclaration", "TSTypeAliasDeclaration", "TSInterfaceDeclaration"]);
const SIGNS = new Set(["-", "+"]);

/** The name of a call: a name, or a member of a name written with a dot (`s.text`). */
const isCallee = (node: Node): boolean => node.type === "Identifier" || (node.type === "MemberExpression" && !node.computed && isCallee(node.object));

/** `as const`: the only cast that a row may hold. */
const isConstType = (node: Node): boolean => {
  const type: string = node.type;
  return type === "TSTypeReference" && Reflect.get(Reflect.get(node, "typeName"), "name") === "const";
};

/** A value that a row may hold: a literal, a sign and a literal, a template without an expression, data, `as const`, `satisfies`, a call of a name with such values. */
const isValue = (node: Node | null | undefined): boolean => {
  if (!node) return false;
  const type: string = node.type;
  if (type === "TSSatisfiesExpression") return isValue(Reflect.get(node, "expression"));
  if (type === "TSAsExpression") return isConstType(Reflect.get(node, "typeAnnotation")) && isValue(Reflect.get(node, "expression"));
  switch (node.type) {
    case "Literal":
      return !("regex" in node) && !("bigint" in node);
    case "UnaryExpression":
      return SIGNS.has(node.operator) && node.argument.type === "Literal" && typeof node.argument.value === "number";
    case "TemplateLiteral":
      return node.expressions.length === 0;
    case "ArrayExpression":
      return node.elements.every(isValue);
    case "ObjectExpression":
      return node.properties.every((property) => property.type === "Property" && !property.computed && isValue(property.value));
    case "CallExpression":
      return isCallee(node.callee) && node.arguments.every(isValue);
    default:
      return false;
  }
};

/** Only an import, a type, and a `const` of such values belong in a file of data rows. */
const isData = (node: Node): boolean => {
  const type: string = node.type;
  return ALLOWED.has(type) || (node.type === "VariableDeclaration" && node.kind === "const" && node.declarations.every((declaration) => declaration.id.type === "Identifier" && isValue(declaration.init)));
};

export const fileClass: Rule.RuleModule = {
  meta: { type: "problem", schema: [], ...REPORTING },
  create: (context) => {
    if (!DATA_FILE.test(context.filename)) return {};
    const reportFunction = (node: Node): void => context.report({ node, ...problem("a function in a file of data rows") });
    return {
      Program: (program) => {
        for (const statement of program.body) {
          const target = statement.type === "ExportNamedDeclaration" && statement.declaration ? statement.declaration : statement;
          if (!isData(target)) context.report({ node: statement, ...problem(`${target.type} is not data: a file of data rows holds imports, types and constants only`) });
        }
      },
      FunctionExpression: reportFunction,
      ArrowFunctionExpression: reportFunction,
    };
  },
};
