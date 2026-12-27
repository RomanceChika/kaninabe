import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// arch/v3/interfaces.md section 22: what the entries ./actor, ./actor/wire, ./actor/forge, ./executor, ./permission, ./ports, ./refusal and ./result export, and what their types refuse (entries.type-control.ts).

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../../..");
const control = join(here, "entries.type-control.ts");

const ENTRIES: Readonly<Record<string, readonly string[]>> = {
  actor: ["Actor", "ActorShape", "Assurance", "Claims", "ResolvedRoles", "WireIdentity", "createActorResolver", "rolesOf"],
  "actor/wire": ["OpenedIdentity", "openIdentity", "wireArguments"],
  "actor/forge": ["forgeActor", "sealIdentity"],
  executor: ["Decided", "Executor", "FactError", "PlanResult", "PlanVersionError", "RunPlanCommand", "RunPlanDeps", "StepAllowed", "createExecutor"],
  permission: ["Affordance", "AffordanceDecision", "AffordanceFacts", "StepDecision", "StepFacts", "decideAffordance", "decideStep"],
  ports: ["ActorRowReader", "Clock", "CommitOutcome", "DbFailure", "FactReader", "FactScalar", "Json", "ListCaller", "RpcCallOptions", "RpcCaller", "RpcReturn", "SessionReader"],
  refusal: ["classifyDbFailure", "commitOfDbError"],
  result: ["ActionError", "ActionResult", "FieldIssue", "Result"],
};

const base = ts.readConfigFile(join(root, "tsconfig.base.json"), ts.sys.readFile);
const options: ts.CompilerOptions = { ...ts.convertCompilerOptionsFromJson(base.config?.compilerOptions ?? {}, root).options, noEmit: true, types: [] };

const text = readFileSync(control, "utf8");
// The expect-error directives are switched off, so that the diagnostic of each control line can be read.
const bare = text.replaceAll("\n// @ts-expect-error\n", "\n// (error expected here)\n");
const host = ts.createCompilerHost(options);
const read = host.getSourceFile.bind(host);
host.getSourceFile = (name, version, onError, create) => (name === control ? ts.createSourceFile(name, bare, version, true) : read(name, version, onError, create));
const program = ts.createProgram([control], options, host);
const lines = text.split("\n");

/** The diagnostics of the control file, as `line:code` with a 1-based line. */
const found = ts.getPreEmitDiagnostics(program, program.getSourceFile(control)).map((d) => {
  const line = d.file === undefined || d.start === undefined ? 0 : d.file.getLineAndCharacterOfPosition(d.start).line + 1;
  return `${line}:${d.code}`;
});
/** The `line:code` that each `control` marker writes; the statement is two lines under the marker. */
const written = lines.flatMap((line, i) => {
  const marker = /^\/\/ control (\S+) TS(\d+)$/u.exec(line);
  return marker === null ? [] : [{ name: marker[1], at: `${i + 3}:${marker[2]}` }];
});
const refused = (...names: readonly string[]): readonly string[] => written.filter(({ name, at }) => names.includes(name ?? "") && found.includes(at)).map(({ name }) => name ?? "");

/** The names that an entry exports, types and values, and those of them that are values. */
const exported = (entry: string): { readonly all: readonly string[]; readonly values: readonly string[] } => {
  const file = ts.resolveModuleName(`@kaninabe/runtime/${entry}`, control, options, host).resolvedModule?.resolvedFileName;
  const source = file === undefined ? undefined : program.getSourceFile(file);
  const checker = program.getTypeChecker();
  const symbol = source === undefined ? undefined : checker.getSymbolAtLocation(source);
  const all = symbol === undefined ? [] : checker.getExportsOfModule(symbol);
  const isValue = (s: ts.Symbol): boolean => ((s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s).flags & ts.SymbolFlags.Value) !== 0;
  const names = (symbols: readonly ts.Symbol[]): string[] => symbols.map((s) => s.name).sort();
  return { all: names(all), values: names(all.filter(isValue)) };
};

describe("the entries", () => {
  it("RT-040 export the declarations of the book that have landed, and nothing else", () => {
    for (const [entry, names] of Object.entries(ENTRIES)) expect(exported(entry).all, entry).toStrictEqual(names);
  });

  it("RT-040 the declarations are the book's", () => {
    const at = lines.indexOf("export const declared: readonly [") + 1;
    expect(at).toBeGreaterThan(1);
    expect(found.filter((d) => Number(d.split(":")[0]) >= at)).toStrictEqual([]);
  });

  it("RT-040 control: every control line fails with its own diagnostic, and no other line does", () => {
    expect(written.length).toBe(8);
    expect([...found].sort()).toStrictEqual(written.map(({ at }) => at).sort());
  });

  it("RT-070 ./ports and ./result hold types only", () => {
    expect([exported("ports").values, exported("result").values]).toStrictEqual([[], []]);
  });

  it("RT-070 control: the values of the other entries are seen", () => {
    expect([exported("actor").values, exported("refusal").values]).toStrictEqual([["createActorResolver", "rolesOf"], ["classifyDbFailure", "commitOfDbError"]]);
  });
});

describe("the types that nobody writes by hand", () => {
  it("RT-053 an actor, a set of roles and an identity written by hand do not compile", () => {
    const names = ["actor-by-hand", "roles-by-hand", "identity-by-hand", "empty-identity"];
    expect(refused(...names)).toStrictEqual(names);
  });

  it("RT-053 an actor is not taken where an identity is sent", () => {
    expect(refused("call-as-an-actor")).toStrictEqual(["call-as-an-actor"]);
  });

  it("RT-081 an affordance written by hand does not compile, and neither one nor a refusal gives a permit", () => {
    const names = ["affordance-by-hand", "affordance-as-a-permit", "permit-of-a-refusal"];
    expect(refused(...names)).toStrictEqual(names);
  });

  it("RT-053 control: the real ones compile", () => {
    const twins = lines.flatMap((line, i) => (line.startsWith("// twin ") ? [`${i + 2}:`] : []));
    expect(twins.length).toBe(written.length);
    expect(found.filter((d) => twins.some((twin) => d.startsWith(twin)))).toStrictEqual([]);
  });
});
