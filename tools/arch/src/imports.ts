import ts from "typescript";

export type ImportKind = "import" | "type-import" | "export-from" | "dynamic" | "require";

export interface ImportRef {
  readonly kind: ImportKind;
  readonly specifier: string;
  /** Set only when the name is no string literal: the specifier is then `""`, as it is for a literal without a character. */
  readonly computed?: true;
}

/** `require`, `import x = require(...)` and `import(...)` have no specifier the check can name when the argument is not a string literal: the reference is read all the same. */
const nameOf = (argument: ts.Expression | undefined): Omit<ImportRef, "kind"> =>
  argument !== undefined && ts.isStringLiteralLike(argument) ? { specifier: argument.text } : { specifier: "", computed: true };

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
    return { kind: "require", ...nameOf(node.moduleReference.expression) };
  }
  return undefined;
};

/** The reference that a dynamic `import(...)` or a `require(...)` call makes, when it makes one. */
const callRef = (node: ts.Node): ImportRef | undefined => {
  if (!ts.isCallExpression(node)) return undefined;
  const kind = callKind(node);
  if (kind === undefined) return undefined;
  return { kind, ...nameOf(node.arguments[0]) };
};

/** The reference that a type `import("...")` or a `declare module "..."` makes. The argument of the first is a string literal in every source that compiles. */
const typeRef = (node: ts.Node): ImportRef | undefined => {
  if (ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name)) return { kind: "type-import", specifier: node.name.text };
  return ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal) ? { kind: "type-import", specifier: node.argument.literal.text } : undefined;
};

const refOf = (node: ts.Node): ImportRef | undefined => declarationRef(node) ?? callRef(node) ?? typeRef(node);

/** The references of the `/// <reference ... />` lines. A `path` is relative to the file even when it does not start with a dot. */
const headRefs = (file: ts.SourceFile): ImportRef[] => [
  ...file.referencedFiles.map(({ fileName }): ImportRef => ({ kind: "type-import", specifier: /^[./\\]/.test(fileName) ? fileName : `./${fileName}` })),
  ...file.typeReferenceDirectives.map(({ fileName }): ImportRef => ({ kind: "type-import", specifier: fileName })),
];

/** Every reference of a source file to another module, in the order of the text; the `/// <reference ... />` lines come first. */
export const readImports = (source: string, fileName: string): ImportRef[] => {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2023, true);
  const refs: ImportRef[] = headRefs(file);
  const visit = (node: ts.Node): void => {
    const ref = refOf(node);
    if (ref !== undefined) refs.push(ref);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return refs;
};
