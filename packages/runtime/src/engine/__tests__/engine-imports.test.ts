import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// packages/runtime/SPEC.md RT-002: the engine source imports `@kaninabe/contract/plan` and relative files inside the engine folder, and nothing else.

const ENGINE = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const literal = (node: ts.Node | undefined): string => (node !== undefined && ts.isStringLiteralLike(node) ? node.text : "<computed>");

/** The module that a call names, if the call is an `import()` or a `require`. */
const called = (node: ts.CallExpression): string[] => {
  const loads = node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === "require");
  return loads ? [literal(node.arguments[0])] : [];
};

/** The module that a node names, if it is an import, a re-export, an `import()` or a `require`. */
const named = (node: ts.Node): string[] => {
  if (ts.isImportDeclaration(node)) return [literal(node.moduleSpecifier)];
  if (ts.isExportDeclaration(node)) return node.moduleSpecifier === undefined ? [] : [literal(node.moduleSpecifier)];
  if (ts.isExternalModuleReference(node)) return [literal(node.expression)];
  if (ts.isImportTypeNode(node)) return [ts.isLiteralTypeNode(node.argument) ? literal(node.argument.literal) : "<computed>"];
  return ts.isCallExpression(node) ? called(node) : [];
};

const allowed = (file: string, specifier: string): boolean =>
  specifier === "@kaninabe/contract/plan" || (specifier.startsWith(".") && resolve(dirname(file), specifier).startsWith(ENGINE + sep) && !specifier.includes("__tests__"));

/** The modules that the source text of `file` names and that the engine may not import. */
const outside = (file: string, text: string): string[] => {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const specifiers = [...source.typeReferenceDirectives, ...source.referencedFiles].map((reference) => reference.fileName);
  const visit = (node: ts.Node): void => {
    specifiers.push(...named(node));
    ts.forEachChild(node, visit);
  };
  visit(source);
  return specifiers.filter((specifier) => !allowed(file, specifier));
};

const AMBIENT = new Set(["process", "globalThis", "Math", "performance", "crypto", "fetch", "setTimeout", "Intl"]);

/** What the source reads that is neither an argument nor an import: the clock, chance and the process. A `Date` made from a value is none of them. */
const ambient = (text: string): string[] => {
  const names: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && AMBIENT.has(node.text)) names.push(node.text);
    if (ts.isIdentifier(node) && node.text === "Date" && !(ts.isNewExpression(node.parent) && node.parent.arguments?.length === 1)) names.push("Date");
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile("probe.ts", text, ts.ScriptTarget.Latest, true));
  return names;
};

const probe = join(ENGINE, "probe.ts");
const sources = readdirSync(ENGINE, { recursive: true, encoding: "utf8" })
  .filter((name) => /\.[cm]?[jt]sx?$/u.test(name) && !name.split(sep).includes("__tests__"))
  .map((name) => join(ENGINE, name));

describe("imports of the engine", () => {
  it("RT-002 names nothing but the contract plan and its own files", () => {
    expect(sources.length).toBeGreaterThan(0);
    const bad = sources.flatMap((file) => outside(file, readFileSync(file, "utf8")).map((specifier) => `${relative(ENGINE, file)}: ${specifier}`));
    expect(bad).toStrictEqual([]);
  });

  it("RT-002 reads no clock, no chance and no process", () => {
    expect(sources.flatMap((file) => ambient(readFileSync(file, "utf8")))).toStrictEqual([]);
  });

  it("RT-002 control: finds each of them, and takes a date made from a value", () => {
    const bad = ["Date.now()", "new Date()", "Date()", "process.env.A", "globalThis.a", "Math.random()", "performance.now()"];
    expect(bad.filter((text) => ambient(`const a = ${text};`).length === 0)).toStrictEqual([]);
    expect(ambient("const a = new Date(text).getTime();")).toStrictEqual([]);
  });

  it.each([
    'import { a } from "./__tests__/world.ts";',
    'import { a } from "@kaninabe/contract";',
    'import type { A } from "@kaninabe/contract/test-data";',
    'import "node:fs";',
    'export * from "zod";',
    'const a = require("zod");',
    "const a = await import(name);",
    'type A = import("zod").ZodType;',
    '/// <reference types="node" />',
    'import { a } from "../index.ts";',
  ])("RT-002 control: finds the import in %s", (text) => {
    expect(outside(probe, text)).not.toStrictEqual([]);
  });

  it("RT-002 control: takes the contract plan and a file of the engine", () => {
    expect(outside(probe, 'import type { GuardData } from "@kaninabe/contract/plan";\nexport * from "./guard.ts";')).toStrictEqual([]);
  });
});
