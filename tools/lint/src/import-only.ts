import { isBuiltin } from "node:module";
import type { Rule, Scope } from "eslint";
import type { ExportSpecifier, ImportDeclaration } from "estree";
import { builtins, names } from "./import-only.table.ts";
import { REPORTING, problem } from "./report.ts";

const NAMES: ReadonlySet<string> = new Set(names);
const USES: ReadonlyMap<string, readonly string[]> = new Map(builtins.map(({ name, uses }) => [name, uses]));
const TYPES = new Set(["TSInterfaceDeclaration", "TSLiteralType", "TSTypeLiteral", "TSTypePredicate", "TSTypeQuery"]);

/** Whether a declaration is gone when the code runs: a `declare`, an import of a type, a function without a body. */
const isGone = (node: unknown): boolean => typeof node === "object" && node !== null && (Reflect.get(node, "declare") === true || Reflect.get(node, "importKind") === "type" || Reflect.get(node, "type") === "TSDeclareFunction");

/** Whether a definition makes a value. A type is none, and a namespace may hold nothing but types. */
const makes = (definition: Scope.Definition): boolean =>
  Reflect.get(definition, "isVariableDefinition") === true && String(definition.type) !== "TSModuleName" && !isGone(definition.node) && !isGone(definition.parent);

/** Whether the file itself makes what the reference names. A name of the language or of the host has no definition, and neither has `arguments` in a function. */
const isOwn = ({ resolved }: Scope.Reference): boolean => resolved !== null && (resolved.defs.length === 0 ? resolved.scope.type !== "global" : resolved.defs.some(makes));

/** Whether a node stands in a type, which is gone when the code runs. */
const inType = (node: Rule.Node): boolean => TYPES.has(node.type) || (node.parent !== null && inType(node.parent));

/** The text of a string, or of a template without an expression. */
const textOf = (node: Rule.Node): unknown => (node.type === "TemplateLiteral" && node.expressions.length === 0 ? node.quasis[0]?.value.cooked : Reflect.get(node, "value"));

/** The name in every import and re-export that is still there when the code runs. */
const SOURCES = ["ImportDeclaration[importKind!='type']", "ExportNamedDeclaration[exportKind!='type']", "ExportAllDeclaration[exportKind!='type']", "ImportExpression"].map((from) => `${from} > .source`).join(", ");

/** The name that one entry of an import or a re-export takes from its source, and `*` for all of it at once. */
const nameOf = (entry: ImportDeclaration["specifiers"][number] | ExportSpecifier): string => {
  if (entry.type === "ImportDefaultSpecifier" || entry.type === "ImportNamespaceSpecifier") return "*";
  const name = entry.type === "ImportSpecifier" ? entry.imported : entry.local;
  return String(name.type === "Identifier" ? name.name : name.value);
};

/** The names that an import or a re-export takes when the code runs. */
const taken = (from: Rule.Node | null): string[] => {
  if (from?.type !== "ImportDeclaration" && from?.type !== "ExportNamedDeclaration") return ["*"];
  return from.specifiers.filter((entry) => Reflect.get(entry, "importKind") !== "type" && Reflect.get(entry, "exportKind") !== "type").map(nameOf);
};

const NAME = "Identifier[name='constructor']";
/** The places that read the member `constructor` by its name: with a dot, and in a pattern. */
const MEMBERS = `MemberExpression[computed=false] > ${NAME}.property, ObjectPattern > Property[computed=false] > ${NAME}.key`;
/** The text `constructor`, but for an element of the list in `new Set([…])` and the key that an object or a class declares without brackets. */
const TEXTS = [":matches(Literal[value='constructor'], TemplateLiteral[expressions.length=0][quasis.0.value.cooked='constructor'])", ":not(NewExpression[callee.name='Set'] > ArrayExpression > *)", ":not(ObjectExpression > Property[computed=false] > .key)", ":not(MethodDefinition[computed=false] > .key)"].join("");

/** The name of the member that a host calls with the parts of a stack, in any place: a name of its own, a key, a text. No module needs it. */
const HOOKS = ["Identifier[name='prepareStackTrace']", "Literal[value='prepareStackTrace']", "TemplateLiteral[expressions.length=0][quasis.0.value.cooked='prepareStackTrace']"].join(", ");

export const importOnly: Rule.RuleModule = {
  meta: { type: "problem", schema: [], ...REPORTING },
  create: (context) => {
    const report = (node: Rule.Node, text: string): void => context.report({ node, ...problem(`${text}: a module gets the code that it runs only by an import`) });
    /** The names of the file that it does not make itself, which stand where the code runs. */
    const free = new Set(context.sourceCode.scopeManager.scopes.flatMap(({ references }) => references.filter((reference) => Reflect.get(reference, "isValueReference") === true && !isOwn(reference)).map(({ identifier }): unknown => identifier)));
    return {
      Identifier: (node: Rule.Node) => {
        const name = String(Reflect.get(node, "name"));
        if (free.has(node) && !NAMES.has(name) && !inType(node)) report(node, `\`${name}\` is not made in this file and has no row in \`import-only.table.ts\``);
      },
      "MetaProperty[meta.name='import']": (node: Rule.Node) => report(node, "`import.meta`"),
      [MEMBERS]: (node: Rule.Node) => report(node, "the member `constructor`"),
      [TEXTS]: (node: Rule.Node) => {
        if (!inType(node)) report(node, "the text `constructor` outside `new Set([…])`");
      },
      [HOOKS]: (node: Rule.Node) => {
        if (!inType(node)) report(node, "the name `prepareStackTrace`");
      },
      [SOURCES]: (node: Rule.Node) => {
        const name = textOf(node);
        if (typeof name !== "string" || !(name.startsWith("node:") || isBuiltin(name))) return;
        const uses = USES.get(name);
        if (uses === undefined) report(node, `\`${name}\` is a part of Node without a row in \`import-only.table.ts\``);
        else for (const use of taken(node.parent)) if (!uses.includes(use)) report(node, `\`${use}\` of \`${name}\` is not in its row in \`import-only.table.ts\``);
      },
    };
  },
};
