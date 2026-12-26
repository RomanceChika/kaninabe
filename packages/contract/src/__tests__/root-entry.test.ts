import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// D-01a, arch/v3/interfaces.md section 4: there is no root entry.
// The source is read as a text; the root name is not imported, so no file of the tree names an entry that does not exist.

const SOURCE = resolve(dirname(fileURLToPath(import.meta.url)), "../index.ts");

const isEmptyExport = (node: ts.ExportDeclaration): boolean =>
  node.moduleSpecifier === undefined && node.exportClause !== undefined && ts.isNamedExports(node.exportClause) && node.exportClause.elements.length === 0;

/** The statements of the source other than the empty `export {}`, which exports nothing. */
const statementsOf = (text: string): string[] =>
  ts
    .createSourceFile("index.ts", text, ts.ScriptTarget.Latest, true)
    .statements.filter((node) => !(ts.isExportDeclaration(node) && isEmptyExport(node)))
    .map((statement) => statement.getText());

const MANIFEST = resolve(dirname(SOURCE), "../package.json");

/** The entries that section 4 of the book declares. */
const DECLARED_ENTRIES = ["./plan", "./test-data", "./ui"];

/** The fields of a manifest that name a root entry without `exports`. */
const ROOT_FIELDS = ["main", "module", "types", "typings", "browser"];

/** What a parsed package.json gets wrong. `undefined` stands for no package.json. */
const rootEntries = (manifest: Readonly<Record<string, unknown>> | undefined): string[] => {
  if (manifest === undefined) return [];
  const { exports } = manifest;
  // without `exports`, and with a string or a list, the package has a root entry or opens every file
  const declaredOnly = typeof exports === "object" && exports !== null && !Array.isArray(exports) && Object.keys(exports).every((name) => DECLARED_ENTRIES.includes(name));
  return [...(declaredOnly ? [] : ["exports"]), ...ROOT_FIELDS.filter((field) => Object.hasOwn(manifest, field))];
};

describe("CT-128 root entry of the package", () => {
  it("CT-128 has no statement in its source but the empty export, types included", () => {
    expect(statementsOf(readFileSync(SOURCE, "utf8"))).toStrictEqual([]);
  });

  it("CT-128 control: one more export is a statement", () => {
    expect(statementsOf(`${readFileSync(SOURCE, "utf8")}\nexport const PLAN_VERSION = 1;`)).toStrictEqual(["export const PLAN_VERSION = 1;"]);
  });

  it.each([
    'export type { RefusalKind } from "./plan/index.ts";',
    'export * from "./plan/index.ts";',
    'export {} from "./plan/index.ts";',
    "export type A = string;",
    "export interface B { b: string }",
    "export declare const C: 1;",
    "export default 1;",
    "const a = 1;",
  ])("CT-128 control: %s is more than the empty export", (text) => {
    expect(statementsOf(`export {};\n${text}`)).toStrictEqual([text]);
  });

  it("CT-128 names only declared entries in package.json, when there is one", () => {
    const manifest: Record<string, unknown> | undefined = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : undefined;
    expect(rootEntries(manifest)).toStrictEqual([]);
  });

  const plan = { "./plan": "./src/plan/index.ts" };

  it.each([
    { exports: { ".": "./src/index.ts", ...plan } },
    { exports: "./src/index.ts" },
    { exports: ["./src/index.ts"] },
    { exports: { ...plan, "./extra": "./src/extra.ts" } },
    { exports: { "./*": "./src/*.ts" } },
    { exports: plan, main: "./src/index.ts" },
    { exports: plan, types: "./src/index.ts" },
    { exports: plan, module: "./src/index.ts" },
    { exports: plan, typings: "./src/index.ts" },
    { exports: plan, browser: "./src/index.ts" },
    { name: "contract" },
  ])("CT-128 control: the manifest %j has a root entry", (manifest) => {
    expect(rootEntries(manifest)).not.toStrictEqual([]);
  });

  it.each([{ exports: plan }, { exports: { ...plan, "./test-data": "./src/test-data/index.ts", "./ui": "./src/ui/index.ts" } }, undefined])("CT-128 control: the manifest %j has no root entry", (manifest) => {
    expect(rootEntries(manifest)).toStrictEqual([]);
  });
});
