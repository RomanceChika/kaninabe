import ts from "typescript";

export type ImportKind = "import" | "type-import" | "export-from" | "dynamic" | "require";

export interface ImportRef {
  readonly kind: ImportKind;
  readonly specifier: string;
}

const literalArgument = (call: ts.CallExpression): string | undefined => {
  const [first] = call.arguments;
  return first !== undefined && ts.isStringLiteralLike(first) ? first.text : undefined;
};

const callKind = (call: ts.CallExpression): ImportKind | undefined => {
  if (call.expression.kind === ts.SyntaxKind.ImportKeyword) return "dynamic";
  return ts.isIdentifier(call.expression) && call.expression.text === "require" ? "require" : undefined;
};

const refOf = (node: ts.Node): ImportRef | undefined => {
  if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
    return { kind: node.importClause?.isTypeOnly === true ? "type-import" : "import", specifier: node.moduleSpecifier.text };
  }
  if (ts.isExportDeclaration(node) && node.moduleSpecifier !== undefined && ts.isStringLiteral(node.moduleSpecifier)) {
    return { kind: "export-from", specifier: node.moduleSpecifier.text };
  }
  if (!ts.isCallExpression(node)) return undefined;
  const kind = callKind(node);
  const specifier = literalArgument(node);
  return kind === undefined || specifier === undefined ? undefined : { kind, specifier };
};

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
