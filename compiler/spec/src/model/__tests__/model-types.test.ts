import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import * as model from "@kaninabe/spec/model";

// A-10a, arch/v3/interfaces.md section 7: what the entry exports, and what its types refuse (model.type-control.ts).

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../../../..");
const control = join(here, "model.type-control.ts");

const options: ts.CompilerOptions = (() => {
  const base = ts.readConfigFile(join(root, "tsconfig.base.json"), ts.sys.readFile);
  const parsed = ts.convertCompilerOptionsFromJson(base.config?.compilerOptions ?? {}, root);
  return { ...parsed.options, noEmit: true, types: [] };
})();

const text = readFileSync(control, "utf8");
const lines = text.split("\n");
// The expect-error directives are switched off, so that the diagnostic of each control line can be read.
const bare = text.replaceAll("\n// @ts-expect-error\n", "\n// (error expected here)\n");

const host = ts.createCompilerHost(options);
const readFile = host.getSourceFile.bind(host);
host.getSourceFile = (name, version, onError, create) => (name === control ? ts.createSourceFile(name, bare, version, true) : readFile(name, version, onError, create));
const program = ts.createProgram([control], options, host);
const source = program.getSourceFile(control);

/** The diagnostics of the control file, as `line:code` with a 1-based line. */
const found = ts.getPreEmitDiagnostics(program, source).map((d) => {
  const line = d.file === undefined || d.start === undefined ? 0 : d.file.getLineAndCharacterOfPosition(d.start).line + 1;
  return `${line}:${d.code}`;
});

/** The `line:code` that each `control` marker of the file writes; the statement is two lines under the marker. */
const written = lines.flatMap((line, i) => {
  const marker = /^\/\/ control (\S+) TS(\d+)$/u.exec(line);
  return marker === null ? [] : [{ name: marker[1], at: `${i + 3}:${marker[2]}` }];
});
const refused = (names: readonly string[]): readonly boolean[] => names.map((name) => found.includes(written.find((c) => c.name === name)?.at ?? "no such control"));
/** Whether the statement under a marker is there and compiles, on every line until the next empty one. */
const compiles = (marker: string): boolean => {
  const first = lines.indexOf(`// ${marker}`) + 2;
  const length = lines.slice(first - 1).findIndex((line) => line === "");
  const last = length === -1 ? lines.length : first + length;
  return first > 1 && !found.some((d) => Number(d.split(":")[0]) >= first && Number(d.split(":")[0]) <= last);
};

/** The names that the entry exports, types and values. */
const symbols = (): readonly ts.Symbol[] => {
  const resolved = ts.resolveModuleName("@kaninabe/spec/model", control, options, host).resolvedModule;
  const entry = resolved === undefined ? undefined : program.getSourceFile(resolved.resolvedFileName);
  const checker = program.getTypeChecker();
  const symbol = entry === undefined ? undefined : checker.getSymbolAtLocation(entry);
  return symbol === undefined ? [] : checker.getExportsOfModule(symbol);
};
const declared = (symbol: ts.Symbol): ts.Symbol => ((symbol.flags & ts.SymbolFlags.Alias) === 0 ? symbol : program.getTypeChecker().getAliasedSymbol(symbol));
const exported = (): readonly string[] => symbols().map((s) => s.name).toSorted();
/** The files that declare the specification. The other files of the unit read documents into it, and what they keep to themselves is no part of it. */
const typeFiles = (): readonly ts.SourceFile[] => program.getSourceFiles().filter(({ fileName }) => /\/spec\/src\/model\/(?:types|frames)\.ts$/u.test(fileName));
/** What the types of the unit are written with, beside keys, unions and lists: the generic types of the language, and the forms that can hide a key (a mapped type, an index signature, a tuple). */
const formsOf = (): readonly string[] => {
  const forms = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isMappedTypeNode(node) || ts.isIndexSignatureDeclaration(node) || ts.isTupleTypeNode(node)) forms.add(ts.SyntaxKind[node.kind]);
    if (ts.isTypeReferenceNode(node) && (program.getTypeChecker().getSymbolAtLocation(node.typeName)?.declarations ?? []).some((d) => program.isSourceFileDefaultLibrary(d.getSourceFile()))) forms.add(node.typeName.getText());
    ts.forEachChild(node, visit);
  };
  for (const file of typeFiles()) visit(file);
  return [...forms].toSorted();
};
/** What the references of the unit point at: the type argument of every `Ref`, but for the one in the declaration of `Ref` itself. */
const targetsOf = (): readonly string[] => {
  const targets = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isTypeReferenceNode(node) && node.typeName.getText() === "Ref") targets.add((node.typeArguments ?? []).map((type) => type.getText()).join());
    ts.forEachChild(node, visit);
  };
  for (const file of typeFiles()) visit(file);
  return [...targets].toSorted();
};
interface Key {
  readonly path: string;
  readonly optional: boolean;
  readonly readonly: boolean;
}
/** What a node that is a list (`[]`) or a mapping (`{}`) says about writing to it. */
const listOf = (node: ts.Node): { readonly mark: string; readonly readonly: boolean } | undefined => {
  if (ts.isArrayTypeNode(node)) return { mark: "[]", readonly: ts.isTypeOperatorNode(node.parent) && node.parent.operator === ts.SyntaxKind.ReadonlyKeyword };
  const name = ts.isTypeReferenceNode(node) ? node.typeName.getText() : undefined;
  if (name === "Array") return { mark: "[]", readonly: false };
  return name === "Record" ? { mark: "{}", readonly: ts.isTypeReferenceNode(node.parent) && node.parent.typeName.getText() === "Readonly" } : undefined;
};
/** Every key of every type that the entry exports and of every type of the unit that one of them names, with the mappings inside them, and every list as the key `[]`. */
const keysOf = (): readonly Key[] => {
  const keys = new Map<string, Key>();
  const seen = new Set<ts.Symbol>();
  const open = (symbol: ts.Symbol | undefined): void => {
    const target = symbol === undefined ? undefined : declared(symbol);
    if (target === undefined || seen.has(target)) return;
    seen.add(target);
    for (const node of target.declarations ?? []) if (node.getSourceFile().fileName.includes("/spec/src/model/") && !ts.isFunctionDeclaration(node)) visit(node, target.name);
  };
  // The members of a union share a path: one that is optional or can be written to is enough.
  const add = (key: Key): void => {
    const known = keys.get(key.path) ?? key;
    keys.set(key.path, { path: key.path, optional: known.optional || key.optional, readonly: known.readonly && key.readonly });
  };
  const visit = (node: ts.Node, path: string): void => {
    if (ts.isPropertySignature(node)) {
      const inner = `${path}.${node.name.getText()}`;
      add({ path: inner, optional: node.questionToken !== undefined, readonly: (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.ReadonlyKeyword) });
      ts.forEachChild(node, (child) => visit(child, inner));
      return;
    }
    const list = listOf(node);
    if (list !== undefined) add({ path: `${path}${list.mark}`, optional: false, readonly: list.readonly });
    if (ts.isTypeReferenceNode(node)) open(program.getTypeChecker().getSymbolAtLocation(node.typeName));
    if (ts.isExpressionWithTypeArguments(node)) open(program.getTypeChecker().getSymbolAtLocation(node.expression));
    ts.forEachChild(node, (child) => visit(child, path));
  };
  for (const symbol of symbols()) open(symbol);
  return [...keys.values()];
};
const VALUES = ["KINDS", "PLACEMENTS", "aggregateOf", "keysOf", "parseDoc", "readProduct", "readSpec", "subjectOf", "tableNameOf", "wantedGlobs"];
const TYPES = [
  "Acceptance", "Access", "AccessRule", "Action", "ActionInput", "Aggregate", "Blocked", "BoundaryRow", "CompleteSpec", "Entity", "Event", "Field", "FieldType", "GroupStatus", "Held", "Hop",
  "IndexDecl", "Invariant", "KindGroup", "Machine", "MigrationFile", "Origin", "Placement", "Product", "ProductDecl", "Query", "ReadResult", "ReadRule", "Ref", "ResolvedPath", "Role",
  "ScreenCatalog", "ScreenCatalogDecl", "ScreenDecl", "ScreenNav", "ScreenPart", "ScreenRead", "Slot", "Spec", "SpecExpr", "State", "SystemMigrations", "TableDecl", "TableMigration", "TestCase",
];

describe("the entry", () => {
  it("SM-001 exports the types of the book, the two tables and the functions, and nothing else", () => {
    expect(exported()).toStrictEqual([...TYPES, "RawDoc", ...VALUES].toSorted());
    expect(Object.keys(model).toSorted()).toStrictEqual(VALUES);
  });
  it("SM-001 the types of a specification stand in the two files that the tests below look through", () => {
    const files = new Set(typeFiles());
    expect(files.size).toBe(2);
    expect(symbols().filter((symbol) => declared(symbol).declarations?.some((node) => files.has(node.getSourceFile())) === true).map(({ name }) => name).toSorted()).toStrictEqual([...TYPES]);
  });

  it("SM-001 control: a kind that no module reads yet has no name here", () => {
    expect(exported()).not.toContain("JobDecl");
    expect(exported()).toContain("TableDecl");
  });

  it("every control line fails with its own code, and nothing else in the file fails", () => {
    expect(written.length).toBe(18);
    expect(found.toSorted()).toStrictEqual(written.map((c) => c.at).toSorted());
  });
});

describe("what the types refuse", () => {
  it("SM-002 a complete specification has no blocked group, in any of its 14 groups", () => {
    expect(refused(["blocked-group", "spec-as-complete", "slot-of-never"])).toStrictEqual([true, true, true]);
    expect(compiles("open-groups")).toBe(true);
  });

  it("SM-002 control: a specification that has errors may have one in each, and takes a complete one", () => {
    expect(["twin blocked-group", "twin spec-as-complete", "twin slot-of-never", "spec-groups"].map(compiles)).toStrictEqual([true, true, true, true]);
  });

  it("SM-003 a reference has a target and an origin", () => expect(refused(["null-target", "undefined-target", "no-origin", "null-origin", "undefined-origin"])).toStrictEqual([true, true, true, true, true]));

  it("SM-003 every reference points at one of five kinds of node, and none of them can be null", () => {
    expect(targetsOf()).toStrictEqual(["Aggregate", "Event", "Field", "Query", "Role"]);
    expect(compiles("ref-targets")).toBe(true);
  });

  it("SM-003 control: with both it is one", () => expect(["twin null-target", "twin undefined-target", "twin no-origin", "twin null-origin", "twin undefined-origin", "open-target"].map(compiles)).toStrictEqual([true, true, true, true, true, true]));

  it("SM-004 no key can be left out but the five that say so, the guard of an event and the condition of a rule least of all", () => {
    expect(refused(["no-guard", "undefined-guard", "no-when", "undefined-when", "no-rule-when", "undefined-rule-when"])).toStrictEqual([true, true, true, true, true, true]);
    expect(keysOf().filter(({ optional }) => optional).map(({ path }) => path).toSorted()).toStrictEqual(["Blocked.on", "Field.limits.format", "Field.limits.max", "Field.limits.maxLength", "Field.limits.min"]);
  });

  it("SM-004 control: null says that there is no condition", () => {
    expect(["twin no-guard", "twin undefined-guard", "twin no-when", "twin undefined-when", "twin no-rule-when", "twin undefined-rule-when"].map(compiles)).toStrictEqual([true, true, true, true, true, true]);
  });

  it("SM-005 a document of a kind that no module reads yet is refused when it is written out, also with a getter that throws", () => {
    expect(refused(["unread-job", "late-job"])).toStrictEqual([true, true]);
    expect(compiles("unread-kinds")).toBe(true);
  });

  it("SM-005 control: a group of such a kind may be empty, and a kind that is read can be made", () => {
    expect(["twin unread-job", "twin late-job", "read-kinds"].map(compiles)).toStrictEqual([true, true, true]);
  });

  it("SM-006 no key and no list of these types can be written to", () => {
    expect(refused(["written-node", "written-list"])).toStrictEqual([true, true]);
    expect(keysOf().filter((key) => !key.readonly)).toStrictEqual([]);
  });

  it("SM-006 no form that `keysOf` cannot read is used, so no key hides from it (SM-004 too)", () => expect(formsOf()).toStrictEqual(["Readonly", "Record"]));

  it("SM-006 control: they can be read, and every type was looked at", () => {
    expect(["twin written-node", "twin written-list"].map(compiles)).toStrictEqual([true, true]);
    const seen = new Set(keysOf().map(({ path }) => path.split(/[.[{]/u)[0]));
    const FRAMES = ["AuthFlowDecl", "ConfigDecl", "DesignTokens", "ExclusionDecl", "ExternalDecl", "GuaranteeDecl", "JobDecl", "NotificationDecl", "SurfaceDecl", "TriggerDecl", "Usecase", "UxPrinciples"];
    expect(FRAMES.filter((name) => !seen.has(name))).toStrictEqual([]);
    expect(TYPES.filter((name) => !seen.has(name))).toStrictEqual(["CompleteSpec", "KindGroup", "ScreenCatalog", "SpecExpr"]);
    expect(keysOf().map(({ path }) => path)).toEqual(expect.arrayContaining(["Aggregate.bindings[]", "Aggregate.bindings.expr", "ProductDecl.roots{}", "ReadResult.groups{}", "Spec.aggregates[]", "TableMigration.of.shape"]));
  });
});
