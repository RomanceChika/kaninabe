import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// packages/runtime/SPEC.md RT-041 and RT-054: what the new entries import, and who imports the two entries that make and open an identity.

const src = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const root = resolve(src, "../../..");
const PLAN = "@kaninabe/contract/plan";

const isTest = (file: string): boolean => file.split("/").includes("__tests__");
const under = (folder: string): string[] =>
  readdirSync(join(root, folder), { recursive: true, encoding: "utf8" })
    .map((name) => `${folder}/${name.split(sep).join("/")}`)
    .filter((name) => /\.[cm]?[jt]sx?$/u.test(name) && !name.split("/").includes("node_modules") && !isTest(name));

/** Every text of a source that could name a module: each string literal, wherever it stands, and each reference comment. */
const texts = (file: string, text: string): string[] => {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const all = [...source.typeReferenceDirectives, ...source.referencedFiles].map(({ fileName }) => fileName);
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node)) all.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return all;
};

const ACTOR = "packages/runtime/src/actor";
/** The files of the folder of the actor, but for its entry, and the folders outside whose sources may name each. A file that is not here may be named by nobody outside. Tests may name all of them. */
const DOORS: ReadonlyMap<string, readonly string[]> = new Map([
  ["forge", ["packages/testkit/"]],
  ["wire", ["packages/adapters/postgrest/"]],
  ["identity", ["packages/runtime/src/permission/", "packages/runtime/src/executor/"]],
  ["seal", ["packages/runtime/src/executor/"]],
]);

/** The path that a text names, without its extension and without `index`: whatever way it is written, one file has one name. */
const targetOf = (file: string, written: string): string => {
  const text = written.replaceAll("\\", "/");
  const path = text.startsWith(".") ? relative(root, resolve(root, dirname(file), text)).split(sep).join("/") : posix.normalize(text).replace(/^@kaninabe\/runtime\/actor(?=\/|$)/u, ACTOR);
  return path.replace(/(?:\.d)?\.[cm]?[jt]sx?$/u, "").replace(/\/(?:index)?$/u, "");
};

const mayName = (file: string, door: string): boolean => (file.startsWith(`${ACTOR}/`) ? door.split("/")[0] !== "forge" || file.startsWith(`${ACTOR}/forge/`) : (DOORS.get(door) ?? []).some((folder) => file.startsWith(folder)));

/** What a source outside the tests names without being allowed to: a file of the folder of the actor, or a file of a test, which may hand on what it holds. */
const doorsOf = (file: string, text: string): string[] =>
  texts(file, text).map((one) => targetOf(file, one)).flatMap((target) => {
    if (target.includes("/") && isTest(target)) return ["a test"];
    const door = target.startsWith(`${ACTOR}/`) ? target.slice(ACTOR.length + 1) : undefined;
    return door === undefined || mayName(file, door) ? [] : [door];
  });

/** What the two folders that decide may take from the files that also make an actor and roles: only what reads them. */
const READERS: ReadonlyMap<string, readonly string[]> = new Map([[`${ACTOR}/identity`, ["shapeOf", "rolesIn"]], [`${ACTOR}/seal`, ["identityOf"]]]);

/** The names that a source takes from those files beyond the readers. Whatever is no import of single names takes all of them. */
const makersOf = (file: string, text: string): string[] => {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const plain = source.statements.flatMap((one) => (ts.isImportDeclaration(one) && ts.isStringLiteral(one.moduleSpecifier) && one.importClause?.name === undefined && one.importClause?.namedBindings !== undefined && ts.isNamedImports(one.importClause.namedBindings) ? [{ from: one.moduleSpecifier.text, names: one.importClause.namedBindings.elements.map(({ name, propertyName }) => (propertyName ?? name).text) }] : []));
  const named = texts(file, text).filter((one) => READERS.has(targetOf(file, one)));
  const taken = plain.filter(({ from }) => READERS.has(targetOf(file, from)));
  return [...(named.length === taken.length ? [] : ["*"]), ...taken.flatMap(({ from, names }) => names.filter((name) => !(READERS.get(targetOf(file, from)) ?? []).includes(name)))];
};

const importsOf = (file: string, text: string): string[] => ts.preProcessFile(text, true, true).importedFiles.map(({ fileName }) => fileName).filter((name) => {
  const target = relative(root, resolve(root, dirname(file), name)).split(sep).join("/");
  return name !== PLAN && !(name.startsWith(".") && target.startsWith("packages/runtime/src/") && !isTest(target));
});

const read = (file: string): string => readFileSync(join(root, file), "utf8");

describe("the sources of the new entries", () => {
  it("RT-041 import the contract plan and files of the runtime, and nothing else", () => {
    const sources = ["actor", "executor", "permission", "ports", "refusal", "result"].flatMap((entry) => under(`packages/runtime/src/${entry}`));
    expect(sources.length).toBeGreaterThanOrEqual(15);
    expect(sources.flatMap((file) => importsOf(file, read(file)).map((name) => `${file}: ${name}`))).toStrictEqual([]);
  });

  it("RT-041 control: finds another module, and takes the two that are allowed", () => {
    const file = "packages/runtime/src/ports/index.ts";
    const bad = ['import "node:fs";', 'import type { A } from "@kaninabe/contract";', 'export * from "zod";', 'import { a } from "./__tests__/a.ts";', 'import { a } from "../../../contract/src/plan/index.ts";', 'const a = await import("zod");'];
    expect(bad.filter((text) => importsOf(file, text).length !== 1)).toStrictEqual([]);
    expect(importsOf(file, `import type { A } from "${PLAN}";\nimport { b } from "../actor/index.ts";`)).toStrictEqual([]);
  });
});

describe("the files that make and open an identity", () => {
  it("RT-054 no source names them but the ones on the list, and none names a file of a test", () => {
    const sources = [...under("packages"), ...under("compiler")];
    expect(sources).toContain("packages/runtime/src/actor/index.ts");
    expect(sources.flatMap((file) => doorsOf(file, read(file)).map((door) => `${file}: ${door}`))).toStrictEqual([]);
  });

  it("RT-054 the two folders that decide take only what reads an actor, and nothing that makes one", () => {
    const sources = ["permission", "executor"].flatMap((folder) => under(`packages/runtime/src/${folder}`));
    expect(sources.flatMap((file) => makersOf(file, read(file)).map((name) => `${file}: ${name}`))).toStrictEqual([]);
  });

  it("RT-054 control: finds a maker, whatever way it is taken", () => {
    const from = '"../actor/identity.ts"';
    const found = (text: string): string => makersOf("packages/runtime/src/executor/a.ts", text).join();
    for (const [text, names] of [[`import { makeActor } from ${from};`, "makeActor"], [`import { shapeOf, resolved as rolesIn } from ${from};`, "resolved"], [`import * as all from ${from};`, "*"], [`export * from ${from};`, "*"], [`const a = await import(${from});`, "*"], ['import { seal } from "../actor/seal.ts";', "seal"]] as const) expect(found(text), text).toBe(names);
    expect(found(`import { shapeOf } from ${from}; import { identityOf } from "../actor/seal.ts";`)).toBe("");
  });

  it("RT-054 control: finds every way to name them, and takes the two that may", () => {
    const forge = "@kaninabe/runtime/actor/forge";
    const found = (file: string, text: string): string => doorsOf(file, text).join();
    for (const text of [`import { forgeActor } from "${forge}";`, `export * from "${forge}";`, `const a = await import("${forge}");`, `const a = require("${forge}");`, `type A = import("${forge}").A;`, `const a = "${forge}";`]) expect(found("packages/hosts/next/src/a.ts", text), text).toBe("forge");
    expect(found("packages/runtime/src/entry/index.ts", 'import { a } from "../actor/forge/index.ts";')).toBe("forge");
    expect(found("packages/runtime/src/entry/index.ts", 'import { a } from "../actor/wire";')).toBe("wire");
    for (const [name, end] of ["seal", "identity", "helper", "forge", "wire"].flatMap((one) => ["", ".ts", ".js", ".mjs", ".d.ts"].map((ending) => [one, ending] as const))) expect(found("packages/runtime/src/entry/index.ts", `export * from "../actor/${name}${end}";`), name + end).toBe(name);
    expect(found("packages/runtime/src/actor/index.ts", 'import { forgeActor } from "./forge/index.ts";')).toBe("forge");
    for (const text of ["packages/runtime/src/ports/../actor/forge/index.ts", "packages/runtime/src/actor/./forge", "packages/runtime/src/actor/forge/", "./packages/../packages//runtime/src/actor/forge", "@kaninabe/runtime/ports/../actor/forge", "@kaninabe/runtime/actor/./forge"]) expect(found(text.startsWith("./") ? "a.ts" : "packages/runtime/src/actor/index.ts", `export * from "${text}";`), text).toBe("forge");
    for (const text of ["..\\actor\\forge\\index.ts", "..\\actor/forge", ".\\..\\actor\\forge", "@kaninabe\\runtime\\actor\\forge"]) expect(found("packages/runtime/src/entry/index.ts", `export * from ${JSON.stringify(text)};`), text).toBe("forge");
    for (const [folder, doors] of [["permission", "seal,wire,forge"], ["executor", "wire,forge"]]) expect(["identity", "seal", "wire", "forge"].map((door) => found(`packages/runtime/src/${folder}/a.ts`, `export * from "../actor/${door}.ts";`)).filter((door) => door !== "").join(), folder).toBe(doors);
    expect(found("packages/hosts/next/src/a.ts", 'import { forgeActor } from "./__tests__/f.ts";')).toBe("a test");
    expect(found("packages/runtime/src/actor/index.ts", 'import { makeActor } from "./identity.ts";')).toBe("");
    expect(found("packages/adapters/postgrest/src/a.ts", 'import { a } from "@kaninabe/runtime/actor/wire";')).toBe("");
    expect(found("packages/adapters/postgrest/src/a.ts", `import { a } from "${forge}";`)).toBe("forge");
    expect(found("packages/testkit/src/a.ts", `import { a } from "${forge}";`)).toBe("");
    for (const text of ["../actor/index.ts", "../actor/index.js", "../actor", "@kaninabe/runtime/actor", "../actors/seal.ts"]) expect(found("packages/runtime/src/entry/index.ts", `import { a } from "${text}";`), text).toBe("");
  });
});
