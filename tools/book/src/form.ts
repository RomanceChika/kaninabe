import ts from "typescript";
import { classShape, type Side } from "./class-shape.ts";
import { addReadonly } from "./readonly.ts";

const { factory } = ts;
const printer = ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed });
/** The modifiers that the printer puts before a declaration and that are not compared. */
const DROPPED = /^(?:(?:export|declare|default|async) )+/;

/** A function by its signature; nothing when the return type is not written. */
const signature = (node: ts.FunctionDeclaration): ts.Node | undefined => {
  if (node.type === undefined) return undefined;
  return factory.updateFunctionDeclaration(node, node.modifiers, node.asteriskToken, node.name, node.typeParameters, node.parameters, node.type, undefined);
};

/** Whether the initialiser of a value is part of its text. */
type Initialiser = "with initialiser" | "without initialiser";

/**
 * A variable by its name, its written type and, when asked for, its initialiser; nothing for an arrow function, or when
 * neither of the two is there.
 */
const variable = (node: ts.VariableDeclaration, part: Initialiser): ts.Node | undefined => {
  const arrow = node.initializer?.kind === ts.SyntaxKind.ArrowFunction;
  const initializer = part === "with initialiser" ? node.initializer : undefined;
  if (arrow || (node.type === undefined && initializer === undefined)) return undefined;
  const flags = ts.getCombinedNodeFlags(node) & ts.NodeFlags.BlockScoped;
  const one = factory.createVariableDeclaration(node.name, undefined, node.type, initializer);
  return factory.createVariableStatement(undefined, factory.createVariableDeclarationList([one], flags));
};

const typeDeclaration = (node: ts.Node): ts.Node | undefined =>
  ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node) ? node : undefined;

/** The declaration without what is not compared (bodies, and initialisers unless asked for); `undefined` when it cannot be compared. */
const bare = (node: ts.Node, part: Initialiser, side: Side): ts.Node | undefined => {
  if (ts.isClassDeclaration(node)) return classShape(node, side);
  if (ts.isFunctionDeclaration(node)) return signature(node);
  return ts.isVariableDeclaration(node) ? variable(node, part) : typeDeclaration(node);
};

/** Every string literal in one quote style: the value is what is compared. */
const oneQuote: ts.TransformerFactory<ts.Node> = (context) => {
  const visit = (node: ts.Node): ts.Node => (ts.isStringLiteral(node) ? factory.createStringLiteral(node.text) : ts.visitEachChild(node, visit, context));
  return (root) => ts.visitNode(root, visit);
};

const tokens = (node: ts.Node): string[] => {
  const children = node.getChildren();
  return children.length === 0 ? [node.getText()] : children.flatMap(tokens);
};

/** The text token by token: the printer keeps some lines of an initialiser, and spacing does not count. */
const spaced = (text: string): string => tokens(ts.createSourceFile("x.ts", text, ts.ScriptTarget.Latest, true)).join(" ");

const textOf = (node: ts.Node, transformers: ts.TransformerFactory<ts.Node>[], part: Initialiser, side: Side): string | undefined => {
  const shaped = bare(node, part, side);
  if (shaped === undefined) return undefined;
  const [done = shaped] = ts.transform(shaped, transformers).transformed;
  return spaced(printer.printNode(ts.EmitHint.Unspecified, done, node.getSourceFile()).replace(DROPPED, ""));
};

const joined = (nodes: readonly (ts.Node | undefined)[], transformers: ts.TransformerFactory<ts.Node>[], part: Initialiser, side: Side): string | null => {
  const texts = nodes.map((node) => (node === undefined ? undefined : textOf(node, transformers, part, side)));
  return texts.every((text) => text !== undefined) ? texts.join("\n") : null;
};

/** What the code may be taken to say under one name. */
export interface Form {
  /** The texts that the book may write: without the initialiser of a value, and with it. */
  readonly texts: readonly string[];
  /** False when the declaration is in the comparable form only if the book writes one of the texts. */
  readonly fit: boolean;
}

/** A name as the code declares it. */
export const codeForm = (nodes: readonly (ts.Node | undefined)[]): Form => {
  const typed = joined(nodes, [oneQuote], "without initialiser", "code");
  const texts = [typed, joined(nodes, [oneQuote], "with initialiser", "code")].filter((text) => text !== null);
  return { texts, fit: typed !== null };
};

/** The one text of a name as the book writes it, which omits `readonly` (K1); `null` when it cannot be compared, or when two texts differ. */
export const bookForm = (nodes: readonly (ts.Node | undefined)[]): string | null => {
  const texts = new Set(nodes.map((node) => joined([node], [addReadonly, oneQuote], "with initialiser", "book")));
  const [first = null] = texts;
  return texts.size === 1 ? first : null;
};
