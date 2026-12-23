import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { registry, runRegistry } from "./rows.ts";
import type { Outputs } from "./rows.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../../../..");

export const kinds = ["check", "slice", "emitter", "hand-point"] as const;
export type Kind = (typeof kinds)[number];

/** What the four registered rows return on the toy. Written by hand. */
export const expected: Outputs = {
  check: [{ check: "num-even", reason: "odd" }],
  slice: [
    { key: "a.num", value: 3 },
    { key: "b.str", value: "three" },
    { key: "c.flags", value: [true, false, true] },
  ],
  emitter: [{ path: "out.txt", text: "3:three" }],
  "hand-point": [{ path: "root/3" }],
};

export const run = (): Outputs => runRegistry(registry);

export interface Control { kind: string; written: number; actual: number | undefined; twinErrors: number }
export interface Twin { kind: string; errors: number }
export interface KindDiagnostics { controls: Control[]; twins: Twin[] }

const rootDir = join(here, "../../../../..");

/** The options of `tsconfig.base.json` (the ones a type check of the tree uses), read from the file, with no emit and no ambient types. */
const compilerOptions: ts.CompilerOptions = (() => {
  const base = ts.readConfigFile(join(rootDir, "tsconfig.base.json"), ts.sys.readFile);
  const parsed = ts.convertCompilerOptionsFromJson(base.config?.compilerOptions ?? {}, rootDir);
  return { ...parsed.options, noEmit: true, types: [] };
})();

/** The diagnostic codes of a type-control file by 1-based line, with its expect-error directives switched off. */
const codesByLine = (file: string, text: string): Map<number, number[]> => {
  const host = ts.createCompilerHost(compilerOptions);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (name, languageVersion, onError, shouldCreate) =>
    name === file ? ts.createSourceFile(name, text, languageVersion, true) : getSourceFile(name, languageVersion, onError, shouldCreate);
  const program = ts.createProgram([file], compilerOptions, host);
  const lines = new Map<number, number[]>();
  for (const d of ts.getPreEmitDiagnostics(program, program.getSourceFile(file))) {
    if (d.file === undefined || d.start === undefined) continue;
    const line = d.file.getLineAndCharacterOfPosition(d.start).line + 1;
    lines.set(line, [...(lines.get(line) ?? []), d.code]);
  }
  return lines;
};

const diagnosticsOfFile = (kind: Kind): KindDiagnostics => {
  const file = join(here, `${kind}.type-control.ts`);
  const source = readFileSync(file, "utf8");
  const lines = source.split("\n");
  const codes = codesByLine(file, lines.map((l) => (l.trim() === "// @ts-expect-error" ? "// (error expected here)" : l)).join("\n"));
  const controls: Control[] = [];
  const twins: Twin[] = [];
  const twinOf = new Map<string, number>();
  lines.forEach((line, i) => {
    const control = /^\/\/ control (\S+) TS(\d+)$/.exec(line);
    const twin = /^\/\/ twin (\S+)$/.exec(line);
    if (control?.[1] !== undefined && control[2] !== undefined) {
      const statement = i + 3; // 1-based line of the statement after the directive
      const found = codes.get(statement) ?? [];
      controls.push({ kind: control[1], written: Number(control[2]), actual: found.length === 1 ? found[0] : undefined, twinErrors: 0 });
    }
    if (twin?.[1] !== undefined) {
      const errors = (codes.get(i + 2) ?? []).length;
      twinOf.set(twin[1], errors);
      twins.push({ kind: twin[1], errors });
    }
  });
  return { controls: controls.map((c) => ({ ...c, twinErrors: twinOf.get(c.kind) ?? 1 })), twins };
};

export const diagnostics = (): Record<Kind, KindDiagnostics> => ({
  check: diagnosticsOfFile("check"),
  slice: diagnosticsOfFile("slice"),
  emitter: diagnosticsOfFile("emitter"),
  "hand-point": diagnosticsOfFile("hand-point"),
});

// --- the book -----------------------------------------------------------------------------------

export const bookNames = [
  "TupleOnly", "SliceProviders", "defineCheck", "defineEmitter", "defineHandPoint", "defineSlice",
  "Check", "EmitterRow", "HandPointRow", "SliceRow", "RegisteredCheck", "RegisteredEmitter", "RegisteredHandPoint", "ProvidedSlice",
];
const comparedFields = ["needs", "key", "queries", "run", "emit", "points", "compute", "restrict"];

const norm = (text: string): string => text.replace(/\s+/g, " ").replace(/;\s*$/, "").trim();

/** The ts code blocks of the book sections 3, 20 and 21.1. */
const bookBlocks = (book: string): string[] => {
  const blocks: string[] = [];
  let inSection = false;
  let block: string[] | undefined;
  for (const line of book.split("\n")) {
    if (block === undefined) {
      if (/^#{2,3} /.test(line)) inSection = /^## (3|20)\. |^### 21\.1 /.test(line);
      else if (inSection && line === "```ts") block = [];
    } else if (line === "```") {
      blocks.push(block.join("\n"));
      block = undefined;
    } else block.push(line);
  }
  return blocks;
};

const signature = (sf: ts.SourceFile, node: ts.Node): string | undefined => {
  if (ts.isTypeAliasDeclaration(node)) return norm(node.type.getText(sf));
  if (ts.isFunctionDeclaration(node)) {
    const tp = node.typeParameters?.map((p) => p.getText(sf)).join(",") ?? "";
    return norm(`<${tp}>(${node.parameters.map((p) => p.getText(sf)).join(",")}):${node.type?.getText(sf) ?? ""}`);
  }
  if (ts.isInterfaceDeclaration(node)) {
    const tp = node.typeParameters?.map((p) => p.getText(sf)).join(",") ?? "";
    const members = node.members.flatMap((m) => {
      const name = m.name?.getText(sf);
      return name !== undefined && comparedFields.includes(name) ? [norm(m.getText(sf))] : [];
    });
    return `<${tp}> ${members.sort().join(" | ")}`;
  }
  return undefined;
};

const declarations = (sources: string[]): Map<string, string> => {
  const found = new Map<string, string>();
  for (const text of sources) {
    const sf = ts.createSourceFile("block.ts", text, ts.ScriptTarget.ES2023, true);
    for (const node of sf.statements) {
      const name = (ts.isTypeAliasDeclaration(node) || ts.isFunctionDeclaration(node) || ts.isInterfaceDeclaration(node)) ? node.name?.getText(sf) : undefined;
      const sig = signature(sf, node);
      if (name !== undefined && sig !== undefined && !found.has(name)) found.set(name, sig);
    }
  }
  return found;
};

/** Compares the declarations of the fixture's api.ts with those of the book, for the names in `bookNames`. */
export const bookCompared = (): { compared: string[]; mismatched: string[] } => {
  const book = declarations(bookBlocks(readFileSync(join(root, "arch/v3/interfaces.md"), "utf8")));
  const api = declarations([readFileSync(join(here, "api.ts"), "utf8")]);
  const mismatched = bookNames.filter((name) => {
    const a = api.get(name);
    return a === undefined || a !== book.get(name);
  });
  return { compared: [...bookNames], mismatched };
};

// --- no cast ------------------------------------------------------------------------------------

export interface CastFinding { file: string; line: number; kind: "as" | "assertion" | "non-null" | "any" }

/** Every `as` (not `as const`), angle-bracket assertion, non-null assertion and `any` in a source text. */
export const castFindings = (file: string, text: string): CastFinding[] => {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ES2023, true);
  const found: CastFinding[] = [];
  const at = (node: ts.Node, kind: CastFinding["kind"]): void => {
    found.push({ file, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, kind });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isAsExpression(node) && !(ts.isTypeReferenceNode(node.type) && node.type.typeName.getText(sf) === "const")) at(node, "as");
    if (ts.isTypeAssertionExpression(node)) at(node, "assertion");
    if (ts.isNonNullExpression(node)) at(node, "non-null");
    if (node.kind === ts.SyntaxKind.AnyKeyword) at(node, "any");
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
};

/** The `.ts` files directly in the fixture folder that are not tests. */
export const fixtureFiles = (): string[] =>
  readdirSync(here, { encoding: "utf8" })
    .filter((f) => f.endsWith(".ts") && statSync(join(here, f)).isFile() && !f.endsWith(".test.ts"))
    .sort();

/** Scans the fixture's own files (not the test file) for casts, and checks the scan on a copy with every kind planted in it. */
export const castScan = (): { scanned: string[]; findings: CastFinding[]; planted: CastFinding[] } => {
  const scanned = fixtureFiles();
  const findings = scanned.flatMap((f) => castFindings(f, readFileSync(join(here, f), "utf8")));
  const plant = [
    "export const a = 1 as number;",
    "export const b = <number>1;",
    "export const c = [1][0]!;",
    "export const d: any = 1;",
  ].join("\n");
  const planted = castFindings("rows.ts", `${readFileSync(join(here, "rows.ts"), "utf8")}\n${plant}\n`);
  return { scanned, findings, planted };
};
