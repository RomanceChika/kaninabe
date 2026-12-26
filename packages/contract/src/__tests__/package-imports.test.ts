import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { FRAMEWORK_DETAIL_WORDS, MISCONFIGURED_CODE, REFUSALS } from "@kaninabe/contract/plan";

// D-01a, arch/v3/interfaces.md section 4: the package has no dependency, and its non-test source has no import statement but one kind:
// the relative `import type` by which `src/test-data/index.ts` names types of `./plan`.

const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/** Names that load a module without an import. Any use of them counts, however they are reached. */
const LOADERS = ["require", "getBuiltinModule"];

/** The loader that a node names, as an identifier or as a computed member. */
const loader = (node: ts.Node): string[] => {
  const name = ts.isElementAccessExpression(node) ? node.argumentExpression : node;
  const text = ts.isIdentifier(name) || (name !== node && ts.isStringLiteralLike(name)) ? name.text : "";
  return LOADERS.includes(text) ? [text] : [];
};

/** Whether a node is an import: a declaration, a re-export, an `import()` call or an `import()` type. */
const isImport = (node: ts.Node): boolean => {
  if (ts.isImportDeclaration(node) || ts.isImportEqualsDeclaration(node) || ts.isImportTypeNode(node)) return true;
  if (ts.isExportDeclaration(node)) return node.moduleSpecifier !== undefined;
  return ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword;
};

const parse = (file: string, text: string): ts.SourceFile => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);

/** Whether a node of `file` is the one import that the book allows. */
const isAllowed = (file: string, node: ts.Node): boolean =>
  file === join(PACKAGE, "src/test-data/index.ts") &&
  ts.isImportDeclaration(node) &&
  node.importClause?.isTypeOnly === true &&
  ts.isStringLiteral(node.moduleSpecifier) &&
  node.moduleSpecifier.text === "../plan/index.ts";

/** The imports, the reference directives and the loaders in the source text of `file`. */
const imports = (file: string, text: string): string[] => {
  const source = parse(file, text);
  const found = [...source.typeReferenceDirectives, ...source.referencedFiles].map((reference) => reference.fileName);
  const visit = (node: ts.Node): void => {
    found.push(...(isImport(node) && !isAllowed(file, node) ? [node.getText(source)] : []), ...loader(node));
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
};

const sources = readdirSync(join(PACKAGE, "src"), { recursive: true, encoding: "utf8" })
  .filter((name) => /\.[cm]?[jt]sx?$/u.test(name) && !name.split(sep).includes("__tests__"))
  .map((name) => join(PACKAGE, "src", name));

describe("CT-126 imports of the package", () => {
  const probe = join(PACKAGE, "src", "probe.ts");

  it("CT-126 finds an import of another package", () => {
    expect(imports(probe, 'import { z } from "zod";')).not.toStrictEqual([]);
  });

  it.each([
    'import { z } from "zod";',
    'import type { A } from "@kaninabe/base";',
    'import "node:fs";',
    'export * from "zod";',
    'export { z } from "zod";',
    'const a = require("zod");',
    'const a = await import("zod");',
    "const a = await import(name);",
    'import a = require("zod");',
    'type A = import("zod").ZodType;',
    '/// <reference types="node" />',
    'import { a } from "../../../compiler/base/src/index.ts";',
    'export type { A } from "./__tests__/h.ts";',
    'import { a } from "./__tests__/h.ts";',
    'process.getBuiltinModule("node:fs");',
    'globalThis.require("zod");',
    '(require)("zod");',
    'globalThis["require"]("zod");',
    "const load = require;",
    "import { x } from './other';",
    "import type { X } from './other';",
    "export * from './other';",
    "export { x } from './other';",
    "const a = await import('./other');",
    'import type { RefusalKind } from "./plan";',
    'export * from "./plan/index.ts";',
  ])("CT-126 are found in %s", (text) => {
    expect(imports(probe, text)).not.toStrictEqual([]);
  });

  it("CT-126 control: a file with only local declarations and exports has none", () => {
    expect(imports(probe, "const x = 1;\ntype X = string;\nexport { x };\nexport type { X };\nexport const y = x;")).toStrictEqual([]);
  });

  const testData = join(PACKAGE, "src", "test-data", "index.ts");

  it("CT-126 control: src/test-data/index.ts may name types of ./plan by a relative `import type`", () => {
    expect(imports(testData, 'import type { RefusalKind, Stage } from "../plan/index.ts";')).toStrictEqual([]);
  });

  it.each([
    'import { PLAN_VERSION } from "../plan/index.ts";',
    'import { type Stage } from "../plan/index.ts";',
    'import type { Stage } from "../plan/other.ts";',
    'import type { ZodType } from "zod";',
    'export type { Stage } from "../plan/index.ts";',
    'type A = import("../plan/index.ts").Stage;',
  ])("CT-126 control: src/test-data/index.ts may not hold %s", (text) => {
    expect(imports(testData, text)).not.toStrictEqual([]);
  });

  it("CT-126 control: the same `import type` in another file is found", () => {
    expect(imports(probe, 'import type { Stage } from "../plan/index.ts";')).not.toStrictEqual([]);
  });

  it("CT-126 are not in any source file", () => {
    expect(sources.length).toBeGreaterThan(0);
    const bad = sources.flatMap((file) => imports(file, readFileSync(file, "utf8")).map((found) => `${relative(PACKAGE, file)}: ${found}`));
    expect(bad).toStrictEqual([]);
  });

  it("CT-126 have no dependency in package.json", () => {
    const manifest = join(PACKAGE, "package.json");
    const keys: string[] = existsSync(manifest) ? Object.keys(JSON.parse(readFileSync(manifest, "utf8"))) : [];
    expect(keys.filter((key) => /dependencies$/iu.test(key))).toStrictEqual([]);
  });
});

/** Every text that the source writes as a literal or as the name of a member. Comments are not in it. */
const written = (file: string, text: string): string[] => {
  const texts: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node) || ts.isRegularExpressionLiteral(node)) texts.push(node.text);
    else if ((ts.isPropertyAssignment(node) || ts.isPropertySignature(node) || ts.isShorthandPropertyAssignment(node)) && ts.isIdentifier(node.name)) texts.push(node.name.text);
    ts.forEachChild(node, visit);
  };
  visit(parse(file, text));
  return texts;
};

describe("CT-103 one place for each word of the vocabulary", () => {
  const words = [...Object.values(REFUSALS).flatMap((row) => [row.code, row.prefix]), ...Object.keys(FRAMEWORK_DETAIL_WORDS), MISCONFIGURED_CODE];
  const times = (texts: string[], word: string): number => texts.filter((text) => text.includes(word)).length;

  it("CT-103 writes each code, prefix and framework word once", () => {
    const texts = sources.flatMap((file) => written(file, readFileSync(file, "utf8")));
    expect(words.filter((word) => times(texts, word) !== 1)).toStrictEqual([]);
  });

  it.each(words)("CT-103 writes %s exactly once in the source of the package", (word) => {
    expect(times(sources.flatMap((file) => written(file, readFileSync(file, "utf8"))), word)).toBe(1);
  });

  it("CT-103 control: the same literal written a second time is counted twice", () => {
    const table = 'const a = { code: "UC403", resend_expired: 1 };';
    const again = `${table}\nconst b = (code: string) => code === "UC403" || code === "resend_expired";`;
    expect(["UC403", "resend_expired"].map((word) => times(written("probe.ts", table), word))).toStrictEqual([1, 1]);
    expect(["UC403", "resend_expired"].map((word) => times(written("probe.ts", again), word))).toStrictEqual([2, 2]);
  });
});
