import ts from "typescript";

export type ImportKind = "import" | "type-import" | "export-from" | "dynamic" | "require";

export interface ImportRef {
  readonly kind: ImportKind;
  readonly specifier: string;
}

/** `require` and `import x = require(...)` have no specifier the check can name when the argument is not a string literal: they are red all the same. */
const NO_SPECIFIER = "";

const specifierOf = (argument: ts.Expression | undefined): string =>
  argument !== undefined && ts.isStringLiteralLike(argument) ? argument.text : NO_SPECIFIER;

const callKind = (call: ts.CallExpression): ImportKind | undefined => {
  if (call.expression.kind === ts.SyntaxKind.ImportKeyword) return "dynamic";
  return ts.isIdentifier(call.expression) && call.expression.text === "require" ? "require" : undefined;
};

/** The reference that an import, an export-from or an `import x = require(...)` declaration makes, when it makes one. */
const declarationRef = (node: ts.Node): ImportRef | undefined => {
  if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
    return { kind: node.importClause?.isTypeOnly === true ? "type-import" : "import", specifier: node.moduleSpecifier.text };
  }
  if (ts.isExportDeclaration(node) && node.moduleSpecifier !== undefined && ts.isStringLiteral(node.moduleSpecifier)) {
    return { kind: "export-from", specifier: node.moduleSpecifier.text };
  }
  if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
    return { kind: "require", specifier: specifierOf(node.moduleReference.expression) };
  }
  return undefined;
};

/** The reference that a dynamic `import(...)` or a `require(...)` call makes, when it makes one. */
const callRef = (node: ts.Node): ImportRef | undefined => {
  if (!ts.isCallExpression(node)) return undefined;
  const kind = callKind(node);
  if (kind === undefined) return undefined;
  const specifier = specifierOf(node.arguments[0]);
  return kind === "dynamic" && specifier === NO_SPECIFIER ? undefined : { kind, specifier };
};

const refOf = (node: ts.Node): ImportRef | undefined => declarationRef(node) ?? callRef(node);

/** Every module specifier of a source file that the check can name (brief S0-1a, 12.5). */
export const readImports = (source: string, fileName: string): ImportRef[] => {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2023, true);
  const refs: ImportRef[] = [];
  const visit = (node: ts.Node): void => {
    const ref = refOf(node);
    if (ref !== undefined) refs.push(ref);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return refs;
};
