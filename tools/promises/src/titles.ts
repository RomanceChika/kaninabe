import ts from "typescript";

const CALLEES: ReadonlySet<string> = new Set(["it", "test"]);

/** Whether the literal is closed: its text ends with the quote that opens it, and that quote is not taken by a backslash. */
const isClosed = (node: ts.StringLiteral | ts.NoSubstitutionTemplateLiteral, file: ts.SourceFile): boolean => {
  const source = node.getText(file);
  const quote = source.charAt(0);
  if (source.length < 2 || !source.endsWith(quote)) return false;
  const body = source.slice(0, -1);
  return (body.length - body.replace(/\\+$/, "").length) % 2 === 0;
};

const titleOf = (node: ts.Node, file: ts.SourceFile): string | null => {
  if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression) || !CALLEES.has(node.expression.text)) return null;
  const [first] = node.arguments;
  if (first === undefined || !(ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first))) return null;
  return isClosed(first, file) ? first.text : null;
};

/** The titles of the `it` and `test` of a test file: the calls of the identifier `it` or `test` (not `it.each`) whose first argument is a string or a template without a substitution. The text is read by the TypeScript parser, so a comment or a regular expression is not a part of a title. */
export const titlesOf = (text: string): string[] => {
  const file = ts.createSourceFile("a.test.ts", text, ts.ScriptTarget.Latest, true);
  const titles: string[] = [];
  const visit = (node: ts.Node): void => {
    const title = titleOf(node, file);
    if (title !== null) titles.push(title);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return titles;
};

/** The title of a control of `id`. */
export const isControl = (title: string, id: string): boolean => title.startsWith(`${id} control`);

/** The title of a test of `id`: the id and a space, and not a control. */
export const isTest = (title: string, id: string): boolean => title.startsWith(`${id} `) && !isControl(title, id);
