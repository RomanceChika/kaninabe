import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import * as engine from "@kaninabe/runtime/engine";

// D-04a, arch/v3/interfaces.md section 22 `./engine`: what the entry exports, and what its types refuse (engine.type-control.ts).

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../../../..");
const control = join(here, "engine.type-control.ts");

const options: ts.CompilerOptions = (() => {
  const base = ts.readConfigFile(join(root, "tsconfig.base.json"), ts.sys.readFile);
  const parsed = ts.convertCompilerOptionsFromJson(base.config?.compilerOptions ?? {}, root);
  return { ...parsed.options, noEmit: true, types: [] };
})();

const text = readFileSync(control, "utf8");
// The expect-error directives are switched off, so that the diagnostic of each control line can be read.
const bare = text.replaceAll("\n// @ts-expect-error\n", "\n// (error expected here)\n");

const host = ts.createCompilerHost(options);
const read = host.getSourceFile.bind(host);
host.getSourceFile = (name, version, onError, create) => (name === control ? ts.createSourceFile(name, bare, version, true) : read(name, version, onError, create));
const program = ts.createProgram([control], options, host);
const source = program.getSourceFile(control);

/** The diagnostics of the control file, as `line:code` with a 1-based line. */
const found = ts.getPreEmitDiagnostics(program, source).map((d) => {
  const line = d.file === undefined || d.start === undefined ? 0 : d.file.getLineAndCharacterOfPosition(d.start).line + 1;
  return `${line}:${d.code}`;
});

/** The `line:code` that each `control` marker of the file writes; the statement is two lines under the marker. */
const written = text.split("\n").flatMap((line, i) => {
  const marker = /^\/\/ control (\S+) TS(\d+)$/u.exec(line);
  return marker === null ? [] : [{ name: marker[1], at: `${i + 3}:${marker[2]}` }];
});

const at = (name: string): string => written.find((c) => c.name === name)?.at ?? "no such control";

/** The names that the entry exports, types and values. */
const exported = (): string[] => {
  const resolved = ts.resolveModuleName("@kaninabe/runtime/engine", control, options, host).resolvedModule;
  const checker = program.getTypeChecker();
  const entry = resolved === undefined ? undefined : program.getSourceFile(resolved.resolvedFileName);
  const symbol = entry === undefined ? undefined : checker.getSymbolAtLocation(entry);
  return symbol === undefined ? [] : checker.getExportsOfModule(symbol).map((s) => s.name).sort();
};

describe("the entry", () => {
  it("RT-001 exports the ten declarations of the book and nothing else", () => {
    expect(exported()).toStrictEqual(
      ["CreateDecision", "DecisionContext", "DeleteDecision", "FireDecision", "Permit", "Rejected", "WriteDecision", "canFire", "evaluateGuard", "refusedRole"],
    );
    expect(Object.keys(engine).sort()).toStrictEqual(["canFire", "evaluateGuard", "refusedRole"]);
  });

  it("RT-001 control: the declarations are the book's, and a diagnostic outside the control lines would show", () => {
    expect(written.length).toBe(6);
    expect([...found].sort()).toStrictEqual(written.map((c) => c.at).sort());
  });
});

describe("Permit", () => {
  it.each(["empty-object", "branded-object", "string-object", "number-object"])("RT-016 refuses the value written as %s", (name) => {
    expect(found).toContain(at(name));
  });

  it("RT-016 the declaration of Permit is the book's", () => {
    const line = text.split("\n").indexOf("// permit-declaration") + 2;
    expect(text.split("\n")[line - 1]).toContain("Same<Permit,");
    expect(found.filter((d) => d.startsWith(`${line}:`))).toStrictEqual([]);
  });

  it("RT-016 control: the permit of an allowed decision of canFire is taken", () => {
    const twins = text.split("\n").flatMap((line, i) => (line.startsWith("// twin ") ? [`${i + 2}:`] : []));
    expect(twins.length).toBe(written.length);
    expect(found.filter((d) => twins.some((twin) => d.startsWith(twin)))).toStrictEqual([]);
  });

  it.each(["rejected-permit", "rejected-with-permit"])("RT-017 Rejected has no permit: %s", (name) => {
    expect(found).toContain(at(name));
  });

  it("RT-017 neither reading nor writing a permit on a refusal compiles", () => {
    expect(["rejected-permit", "rejected-with-permit"].filter((name) => !found.includes(at(name)))).toStrictEqual([]);
  });

  it("RT-017 control: the allowed branch of a decision has a permit", () => {
    const line = text.split("\n").indexOf("// twin rejected-permit") + 2;
    expect(line).toBeGreaterThan(1);
    expect(text.split("\n")[line - 1]).toContain("allowed.permit");
    expect(found.filter((d) => d.startsWith(`${line}:`))).toStrictEqual([]);
  });
});
