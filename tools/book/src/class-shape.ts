import ts from "typescript";
import { has } from "./source.ts";

const { factory } = ts;

/** Whose class it is: the book may write properties only; the code may have a constructor and members of its own. */
export type Side = "book" | "code";

const hidden = (node: ts.ClassElement | ts.ParameterDeclaration): boolean =>
  has(node, ts.SyntaxKind.PrivateKeyword) || has(node, ts.SyntaxKind.ProtectedKeyword) || (ts.isClassElement(node) && node.name !== undefined && ts.isPrivateIdentifier(node.name));

/** A property of the shape: `readonly` as `from` has it, its name, `?` and its type. */
const property = (from: ts.PropertyDeclaration | ts.ParameterDeclaration, name: ts.PropertyName, type: ts.TypeNode): ts.PropertyDeclaration => {
  const modifiers = has(from, ts.SyntaxKind.ReadonlyKeyword) ? [factory.createModifier(ts.SyntaxKind.ReadonlyKeyword)] : [];
  return factory.createPropertyDeclaration(modifiers, name, from.questionToken, type, undefined);
};

/** The parameters that are properties; `undefined` when one has no written type. */
const fromConstructor = (node: ts.ConstructorDeclaration): (ts.PropertyDeclaration | undefined)[] =>
  node.parameters
    .filter((p) => !hidden(p) && (has(p, ts.SyntaxKind.ReadonlyKeyword) || has(p, ts.SyntaxKind.PublicKeyword)))
    .map((p) => (p.type === undefined || !ts.isIdentifier(p.name) ? undefined : property(p, p.name, p.type)));

const fromMember = (node: ts.ClassElement, side: Side): (ts.PropertyDeclaration | undefined)[] => {
  if (hidden(node)) return side === "code" ? [] : [undefined];
  if (ts.isConstructorDeclaration(node)) return side === "code" ? fromConstructor(node) : [undefined];
  if (!ts.isPropertyDeclaration(node) || node.type === undefined) return [undefined];
  if (has(node, ts.SyntaxKind.StaticKeyword) || has(node, ts.SyntaxKind.AccessorKeyword)) return [undefined];
  return [property(node, node.name, node.type)];
};

/** In code unit order of the names: the order of the properties is not compared. */
const byName = (a: ts.PropertyDeclaration, b: ts.PropertyDeclaration): number => {
  const [first, second] = [a.name.getText(), b.name.getText()];
  return Number(first > second) - Number(first < second);
};

/** The class as its name, what it extends and its properties by name; `undefined` when it cannot be compared. */
export const classShape = (node: ts.ClassDeclaration, side: Side): ts.Node | undefined => {
  const clauses = node.heritageClauses ?? [];
  const implemented = clauses.some((c) => c.token === ts.SyntaxKind.ImplementsKeyword);
  if (has(node, ts.SyntaxKind.AbstractKeyword) || node.typeParameters !== undefined || implemented) return undefined;
  const members = node.members.filter((member) => !ts.isSemicolonClassElement(member)); // a stray `;` declares nothing
  const found = members.flatMap((member) => fromMember(member, side));
  const properties = found.filter((p) => p !== undefined);
  if (properties.length !== found.length) return undefined;
  return factory.updateClassDeclaration(node, node.modifiers, node.name, undefined, node.heritageClauses, [...properties].sort(byName));
};
