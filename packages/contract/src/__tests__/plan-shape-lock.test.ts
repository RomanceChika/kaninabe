import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { PLAN_VERSION } from "@kaninabe/contract/plan";

// D-01a, arch/v3/interfaces.md 4.1: `plan-shape.lock = { version, sha256 of the emitted .d.ts of ./plan }`.
// The declaration is emitted here from the source, so no build output on disk is read. Comments are not part of the shape.
// Three facts of the hash: the .d.ts is made in memory by the compiler API; the files that the entry reaches are concatenated in the order of their paths;
// comments are removed before hashing. A TypeScript upgrade may change the hash: the PR that upgrades recomputes the lock.
// A change that only rewrites the value in the lock file is not seen here.

const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
/** The one place that names the source file of the entry `./plan`. */
const ENTRY = join(PACKAGE, "src/plan/index.ts");

const OPTIONS: ts.CompilerOptions = {
  declaration: true,
  emitDeclarationOnly: true,
  removeComments: true,
  newLine: ts.NewLineKind.LineFeed,
  strict: true,
  exactOptionalPropertyTypes: true,
  noUncheckedIndexedAccess: true,
  target: ts.ScriptTarget.ES2023,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowImportingTsExtensions: true,
  types: [],
};

/** The declarations of `entry` and of every file that it reaches, in the order of their paths. `files` replaces or adds source files. */
const declarations = (entry: string, files: Readonly<Record<string, string>> = {}): string => {
  const host = ts.createCompilerHost(OPTIONS);
  const { fileExists, readFile } = host;
  host.fileExists = (name) => Object.hasOwn(files, name) || fileExists(name);
  host.readFile = (name) => files[name] ?? readFile(name);
  const program = ts.createProgram([entry], OPTIONS, host);
  // A hand-written .d.ts is not emitted, so its content would not be in the hash.
  const handWritten = program.getSourceFiles().filter((file) => file.isDeclarationFile && !program.isSourceFileDefaultLibrary(file));
  expect(handWritten.map((file) => file.fileName), `hand-written declarations: ${handWritten.map((file) => file.fileName).join()}`).toStrictEqual([]);
  const emitted = new Map<string, string>();
  const result = program.emit(undefined, (name, output) => emitted.set(name, output), undefined, true);
  expect(result.diagnostics).toStrictEqual([]);
  expect(emitted.size).toBeGreaterThan(0);
  return [...emitted.keys()].sort().map((name) => emitted.get(name)).join("");
};

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

const lock = (): Readonly<Record<string, unknown>> => JSON.parse(readFileSync(join(PACKAGE, "plan-shape.lock"), "utf8"));

describe("CT-127 shape lock of ./plan", () => {
  it("CT-127 has a lock of the two fields version and sha256", () => {
    expect(Object.keys(lock())).toStrictEqual(["version", "sha256"]);
  });

  it("CT-127 has the plan version as the version of the lock", () => {
    expect(lock()["version"]).toBe(PLAN_VERSION);
  });

  it("CT-127 has the sha256 of the declarations of the entry as the sha256 of the lock", () => {
    expect(lock()["sha256"]).toBe(sha256(declarations(ENTRY)));
  });

  it("CT-127 control: one more export in the entry changes the hash", () => {
    const changed = `${readFileSync(ENTRY, "utf8")}\nexport declare const ADDED: 1;\n`;
    expect(sha256(declarations(ENTRY, { [ENTRY]: changed }))).not.toBe(sha256(declarations(ENTRY)));
  });

  it("CT-127 control: a changed member type changes the hash, a changed comment does not", () => {
    const probe = join(PACKAGE, "src", "probe.ts");
    const of = (text: string): string => sha256(declarations(probe, { [probe]: text }));
    const base = of("export interface A { b: string }\n");
    expect(of("export interface A { b: number }\n")).not.toBe(base);
    expect(of("/** note */\nexport interface A { b: string }\n")).toBe(base);
  });

  it("CT-127 control: an entry that reaches a hand-written .d.ts cannot be hashed", () => {
    const probe = join(PACKAGE, "src", "probe.ts");
    const files = { [probe]: 'export type { A } from "./hand";\n', [join(PACKAGE, "src", "hand.d.ts")]: "export interface A { b: string }\n" };
    expect(() => declarations(probe, files)).toThrow(/hand\.d\.ts/u);
  });
});
