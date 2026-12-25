import ts from "typescript";

const { factory } = ts;

/** The generic names that have a readonly twin: the array, the map and the set of K1. */
const TWINS: ReadonlyMap<string, string> = new Map([
  ["Array", "ReadonlyArray"],
  ["Map", "ReadonlyMap"],
  ["Set", "ReadonlySet"],
]);

const isReadonlyOperator = (node: ts.Node): node is ts.TypeOperatorNode => ts.isTypeOperatorNode(node) && node.operator === ts.SyntaxKind.ReadonlyKeyword;

const property = (node: ts.PropertySignature): ts.PropertySignature => {
  const now = [...(ts.getModifiers(node) ?? [])];
  if (now.some((m) => m.kind === ts.SyntaxKind.ReadonlyKeyword)) return node;
  return factory.updatePropertySignature(node, [factory.createModifier(ts.SyntaxKind.ReadonlyKeyword), ...now], node.name, node.questionToken, node.type);
};

const classProperty = (node: ts.PropertyDeclaration): ts.PropertyDeclaration => {
  const now = [...(ts.getModifiers(node) ?? [])];
  if (now.some((m) => m.kind === ts.SyntaxKind.ReadonlyKeyword)) return node;
  return factory.updatePropertyDeclaration(node, [...now, factory.createModifier(ts.SyntaxKind.ReadonlyKeyword)], node.name, node.questionToken, node.type, node.initializer);
};

const reference = (node: ts.TypeReferenceNode): ts.TypeReferenceNode => {
  const twin = TWINS.get(node.typeName.getText());
  return twin === undefined ? node : factory.updateTypeReferenceNode(node, factory.createIdentifier(twin), node.typeArguments);
};

/** The node with K1 applied to itself; its children are already done. */
const own = (node: ts.Node): ts.Node => {
  if (ts.isPropertyDeclaration(node)) return classProperty(node);
  if (ts.isArrayTypeNode(node) || ts.isTupleTypeNode(node)) return factory.createTypeOperatorNode(ts.SyntaxKind.ReadonlyKeyword, node);
  if (ts.isPropertySignature(node)) return property(node);
  return ts.isTypeReferenceNode(node) ? reference(node) : node;
};

/** The type of a rest parameter or of a rest element, to which K1 adds nothing. */
const restType = (node: ts.Node): ts.Node | undefined => {
  if (ts.isRestTypeNode(node)) return node.type;
  const rest = (ts.isParameter(node) || ts.isNamedTupleMember(node)) && node.dotDotDotToken !== undefined;
  return rest ? node.type : undefined;
};

/** K1: `readonly` on every property, array, tuple, map and set. */
export const addReadonly: ts.TransformerFactory<ts.Node> = (context) => {
  const rests = new Set<ts.Node>();
  const visit = (node: ts.Node): ts.Node => {
    const rest = restType(node);
    if (rest !== undefined) rests.add(rest);
    if (rests.has(node)) return ts.visitEachChild(node, visit, context);
    // What already says readonly keeps its one `readonly`: only what is inside it is visited.
    if (isReadonlyOperator(node)) return factory.updateTypeOperatorNode(node, ts.visitEachChild(node.type, visit, context));
    return own(ts.visitEachChild(node, visit, context));
  };
  return (root) => ts.visitNode(root, visit);
};
