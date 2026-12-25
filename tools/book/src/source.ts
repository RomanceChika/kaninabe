import ts from "typescript";
import { Stop } from "./stop.ts";

/** A name and the node that declares it; no node when the form is not a declaration that can be compared. */
export type Named = readonly [string, ts.Node | undefined];

/** The pattern of the name of a mark's list and of a frame line. */
export const IDENTIFIER = "[A-Za-z_$][A-Za-z0-9_$]*";

export const parse = (text: string, what: string): ts.SourceFile => {
  const { diagnostics = [] } = ts.transpileModule(text, { reportDiagnostics: true });
  if (diagnostics.length > 0) throw new Stop(`${what} does not parse`);
  return ts.createSourceFile("x.ts", text, ts.ScriptTarget.Latest, true);
};

export const has = (node: ts.Node, kind: ts.SyntaxKind): boolean =>
  ts.canHaveModifiers(node) && (ts.getModifiers(node)?.some((m) => m.kind === kind) ?? false);

/** The names that a destructuring pattern binds. */
const bound = (name: ts.BindingName): string[] => {
  if (ts.isIdentifier(name)) return [name.text];
  return [...name.elements].filter(ts.isBindingElement).flatMap((element) => bound(element.name));
};

/** A name that a destructuring binds has no node: it is not in the comparable form. */
const variables = (statement: ts.VariableStatement): Named[] =>
  statement.declarationList.declarations.flatMap((d): Named[] => (ts.isIdentifier(d.name) ? [[d.name.text, d]] : bound(d.name).map((n) => [n, undefined])));

const isNamedDeclaration = (statement: ts.Statement) =>
  ts.isFunctionDeclaration(statement) ||
  ts.isClassDeclaration(statement) ||
  ts.isInterfaceDeclaration(statement) ||
  ts.isTypeAliasDeclaration(statement) ||
  ts.isEnumDeclaration(statement) ||
  ts.isModuleDeclaration(statement) ||
  ts.isImportEqualsDeclaration(statement);

/** The names that a top-level statement declares, with the node of each. */
export const declared = (statement: ts.Statement): Named[] => {
  if (ts.isVariableStatement(statement)) return variables(statement);
  if (!isNamedDeclaration(statement) || statement.name === undefined) return [];
  return [[statement.name.text, statement]];
};

/** A declaration whose name has its owner in the section: a type or a function. */
export const isOwned = (node: ts.Node): boolean =>
  ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node);
