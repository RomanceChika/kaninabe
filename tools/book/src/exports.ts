import { posix } from "node:path";
import ts from "typescript";
import { codeForm, type Form } from "./form.ts";
import { declared, has, parse } from "./source.ts";

/** A name that is re-exported from outside the module, with what `from` names. */
export interface Outside {
  readonly from: string;
}

/** A name that two `export *` of one file bring: not in the comparable form, even where no text is compared. */
export interface Ambiguous extends Form {
  readonly ambiguous: true;
}

/** The exports of an entry: what each name is. */
export type Exports = ReadonlyMap<string, Form | Ambiguous | Outside>;

/** What is known of a name: its nodes (`undefined` among them for a form that is not a declaration), where it comes from outside, or that it is ambiguous. */
type Found = readonly (ts.Node | undefined)[] | Outside | "ambiguous";

type Nodes = Map<string, Found>;

interface Context {
  readonly read: (file: string) => string;
  readonly dir: string;
  readonly seen: ReadonlySet<string>;
}

const NOT_COMPARABLE: readonly undefined[] = [undefined];

const localsOf = (file: ts.SourceFile): Map<string, readonly (ts.Node | undefined)[]> => {
  const locals = new Map<string, readonly (ts.Node | undefined)[]>();
  for (const statement of file.statements) {
    for (const [name, node] of declared(statement)) locals.set(name, [...(locals.get(name) ?? []), node]);
  }
  return locals;
};

/** The file that a relative specifier of `from` names, when it is in the same module; none otherwise. */
const targetsOf = (from: string, specifier: string, dir: string): string[] =>
  [specifier]
    .filter((s) => s.startsWith("."))
    .map((s) => posix.join(posix.dirname(from), s))
    .filter((target) => target.startsWith(`${dir}/`));

/** The specifier of `export … from`, or the empty string without `from`. */
export const specifierOf = (statement: ts.ExportDeclaration): string => statement.moduleSpecifier?.getText().slice(1, -1) ?? "";

/** What the targets export; a file that is already being read brings nothing. */
const followed = (targets: readonly string[], context: Context): Nodes =>
  new Map(targets.filter((target) => !context.seen.has(target)).flatMap((target) => [...nodesOf(target, context)]));

/** `export * from`: what the target exports, without its default. */
const star = (targets: readonly string[], context: Context): Nodes => new Map([...followed(targets, context)].filter(([name]) => name !== "default"));

/** What `export { … }` or `export * as` brings. Only `export { a } from` inside the module is comparable: a renaming export, a local one and a namespace are not. */
const named = (targets: readonly string[], clause: ts.NamedExportBindings, context: Context): Nodes => {
  const from = followed(targets, context);
  const bindings = [...[clause].filter(ts.isNamespaceExport), ...[clause].filter(ts.isNamedExports).flatMap((c) => [...c.elements])];
  return new Map(
    bindings.map((binding) => {
      const plain = ts.isExportSpecifier(binding) && binding.propertyName === undefined;
      return [binding.name.text, (plain ? from.get(binding.name.text) : undefined) ?? NOT_COMPARABLE];
    }),
  );
};

/** The names of an `export … from` that leaves the module; `export *` is kept under its specifier, as several may stand. */
export const outside = (specifier: string, clause: ts.NamedExportBindings | undefined): Nodes => {
  if (clause === undefined) return new Map([[`* from ${specifier}`, { from: specifier }]]);
  const bindings = ts.isNamedExports(clause) ? [...clause.elements] : [clause];
  return new Map(bindings.map((binding) => [binding.name.text, { from: specifier }]));
};

const reExported = (path: string, statement: ts.ExportDeclaration, context: Context): Nodes => {
  const specifier = specifierOf(statement);
  const targets = targetsOf(path, specifier, context.dir);
  const clause = statement.exportClause;
  if (specifier !== "" && targets.length === 0) return outside(specifier, clause);
  return clause === undefined ? star(targets, context) : named(targets, clause, context);
};

/** What a statement that is not `export … from` or `export { }` exports. */
const exported = (statement: ts.Statement, locals: ReturnType<typeof localsOf>): Nodes => {
  if (ts.isExportAssignment(statement)) return new Map([["default", NOT_COMPARABLE]]);
  if (!has(statement, ts.SyntaxKind.ExportKeyword)) return new Map();
  if (has(statement, ts.SyntaxKind.DefaultKeyword)) return new Map([["default", NOT_COMPARABLE]]);
  const names = new Set(declared(statement).map(([name]) => name));
  return new Map([...locals].filter(([name]) => names.has(name)));
};

/** Adds what one `export *` brings: a name that an earlier one of the file brought too is ambiguous. */
const bring = (stars: Nodes, found: Nodes): void => {
  for (const [name, nodes] of found) stars.set(name, stars.has(name) && !name.startsWith("* from ") ? "ambiguous" : nodes);
};

const nodesOf = (path: string, context: Context): Nodes => {
  const file = parse(context.read(path), path);
  const next = { ...context, seen: new Set([...context.seen, path]) };
  const locals = localsOf(file);
  const stars: Nodes = new Map();
  const own: Nodes = new Map();
  for (const statement of file.statements) {
    const found = ts.isExportDeclaration(statement) ? reExported(path, statement, next) : exported(statement, locals);
    if (ts.isExportDeclaration(statement) && statement.exportClause === undefined) bring(stars, found);
    else for (const [name, nodes] of found) own.set(name, nodes);
  }
  return new Map([...stars, ...own]); // what the file exports by name wins over `export *`
};

const formOf = (found: Found): Form | Ambiguous | Outside => {
  if (found === "ambiguous") return { ...codeForm(NOT_COMPARABLE), ambiguous: true };
  return "from" in found ? found : codeForm(found);
};

/** The exports of the entry at `path`, a file of the module in `dir`. */
export const exportsOf = (path: string, dir: string, read: (file: string) => string): Exports =>
  new Map([...nodesOf(path, { read, dir, seen: new Set() })].map(([name, found]) => [name, formOf(found)]));
