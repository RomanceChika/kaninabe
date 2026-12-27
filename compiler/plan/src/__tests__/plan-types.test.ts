import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { FORMATS } from "@kaninabe/contract/plan";
import * as plan from "@kaninabe/plan";
import { describe, expect, it } from "vitest";

// What the types of a plan refuse is written in plan.type-control.ts. This test reads the diagnostics of that file with the switches for expected errors turned off.

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../../..");
const control = join(here, "plan.type-control.ts");
const text = readFileSync(control, "utf8");
const bare = text.replaceAll("\n// @ts-expect-error\n", "\n// (error expected here)\n");

const base = ts.readConfigFile(join(root, "tsconfig.base.json"), ts.sys.readFile);
const options: ts.CompilerOptions = { ...ts.convertCompilerOptionsFromJson(base.config?.compilerOptions ?? {}, root).options, noEmit: true, types: [] };
const host = ts.createCompilerHost(options);
const read = host.getSourceFile.bind(host);
host.getSourceFile = (name, version, onError, create) => (name === control ? ts.createSourceFile(name, bare, version, true) : read(name, version, onError, create));
const program = ts.createProgram([control], options, host);

/** The diagnostics of the control file, as `line:code` with a 1-based line. */
const found = ts.getPreEmitDiagnostics(program, program.getSourceFile(control)).map(({ file, start, code }) => `${file === undefined || start === undefined ? 0 : file.getLineAndCharacterOfPosition(start).line + 1}:${code}`);
/** The statement is two lines under its `control` marker and one line under its `twin` marker. */
const lines = text.split("\n");
const written = lines.flatMap((line, index) => {
  const [, name, code] = /^\/\/ control (\S+) TS(\d+)$/u.exec(line) ?? [];
  return name === undefined ? [] : [{ name, at: `${index + 3}:${code}` }];
});
const twins = lines.flatMap((line) => (line.startsWith("// twin ") ? [line.slice("// twin ".length)] : []));

describe("the types", () => {
  it("PK-015 refuse a name, a number or a decimal that nothing has checked, a type outside the closed set, and an access that a plan cannot give", () => {
    expect(written.filter(({ at }) => !found.includes(at)).map(({ name }) => name)).toStrictEqual([]);
    expect(written.length).toBe(35);
  });
  it("PK-015 control: the checked twin of each compiles, and there is no other error", () => {
    expect(twins).toStrictEqual(written.map(({ name }) => name));
    expect(found.filter((at) => !written.some((one) => one.at === at))).toStrictEqual([]);
  });
});

/** Every place where a type of the source is `string`, `number` (`#`), `any` or `unknown`, by the names above it. A brand is such a place too, under its own name. */
const looseFields = (): readonly string[] => {
  const loose = new Map([[ts.SyntaxKind.StringKeyword, ""], [ts.SyntaxKind.NumberKeyword, "#"], [ts.SyntaxKind.AnyKeyword, "?"], [ts.SyntaxKind.UnknownKeyword, "?"]]);
  const src = join(here, "..");
  const walk = (node: ts.Node, above: readonly string[]): readonly string[] => {
    const names = (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node) || ts.isPropertySignature(node)) ? [...above, node.name.getText()] : above;
    const mark = loose.get(node.kind);
    const inner: string[] = [];
    ts.forEachChild(node, (child) => void inner.push(...walk(child, names)));
    return mark === undefined ? inner : [names.join(".") + mark];
  };
  const files = readdirSync(src).filter((file) => file.endsWith(".ts") && !["index.ts", "names.ts", "values.ts", "functions.ts", "conditions.ts"].includes(file));
  return [...new Set(files.flatMap((file) => walk(ts.createSourceFile(file, readFileSync(join(src, file), "utf8"), ts.ScriptTarget.Latest, true), [])))].sort();
};

describe("the fields", () => {
  const BRANDS = "Ident FunctionKey AggregateName RoleId RuleId EventId OperationId QueryId InvariantId EffectId JobId ScreenId";
  // What the platform writes, what a spec says in its own words, and what is only read by people. Whoever prints one of them as a text in SQL quotes it; `SqlFragment.sql` and `reloadStatements` are SQL already.
  const PLATFORM = `ActorIdSource.claim ActorIdSource.setting FunctionCreator.reason FunctionCreator.role PlatformProfile.id PlatformProfile.objectOwner PlatformProfile.roles PlatformProfile.schemas PlatformProfile.sessionClaimsPath
    PlatformProfile.exposure.otherApiExtensions PlatformProfile.exposure.reason PlatformProfile.exposure.reloadStatements PlatformProfile.exposure.schemasSetting PlatformProfile.roleMembers.member PlatformProfile.roleMembers.of
    PlatformProfile.roleMembers.reason PlatformProfile.sessionToken.algorithm PlatformProfile.sessionToken.format PlatformProfile.sessionToken.issuer PlatformProfile.sessionToken.scope SqlFragment.sql`;
  const DATA = `TypedValue.value Cond.ast Cond.bind Cond.kinds Cond.source ClaimGround.values ColumnPlan.comment ColumnPlan.field ConstraintPlan.values DefaultPlan.value ForeignKeyPlan.refuseErased.word PostCheck.word MigrationName.file MigrationName.key
    TableAccess.transitions.from TableAccess.transitions.machine TableAccess.transitions.to OperationPlan.transition.from OperationPlan.transition.machine OperationPlan.transition.to AuthzPlan.state.from AuthzPlan.state.to
    QueryPlan.columns.field QueryPlan.columns.machine QueryPlan.columns.path QueryPlan.includes.name QueryPlan.paging.boundedBy QueryPlan.params.name LoweringProblem.fix LoweringProblem.legacy LoweringProblem.message LoweredRule.guardSource
    LoweredRule.index# InboundDecl.maxBodyBytes# InboundDecl.integration InboundDecl.signatureKey DocFact.cells DocFact.from DocFact.label DocFact.text DocFact.to DocFacts.documents.blocks.marker DocFacts.documents.path
    AffordanceRule.fields AffordanceRule.guardSource EntryPlan.action EntryPlan.save EntryPlan.usecase InputPlan.name InputPlan.values ManualOperation.decision.notComparable OperationPlan.computes OperationPlan.hooks OperationPlan.label
    SystemOrigin.branch SystemOrigin.integration SystemOrigin.route`;

  it("PK-015 no other field of a plan is written as string, number, any or unknown", () => {
    expect(looseFields()).toStrictEqual([BRANDS, PLATFORM, DATA].flatMap((names) => names.split(/\s+/u)).sort());
  });
});

describe("the entry", () => {
  it("PK-016 exports the values of the book and nothing else", () => {
    expect(Object.keys(plan).sort()).toStrictEqual([
      "CLOCK", "REFUSE_OPERATION", "REFUSE_READER", "condOf", "expectedKeyOf", "fixedIdent", "fixedNumber", "functionKey", "ident", "idOf", "madeFunction", "namer", "numberedRow", "paramName", "primaryKeyOf", "recordOf", "typedValue",
    ].sort());
  });
  it("PK-016 control: what is left for a later PR is not there", () => {
    expect(["finalGrants", "ROW_NAMES", "defenseFloorProblems", "DEFENSE_FLOOR"].filter((name) => name in plan)).toStrictEqual([]);
  });
});

describe("the formats", () => {
  const formats = written.filter(({ name }) => name.startsWith("format-of-"));
  it("PK-017 a constraint names no format that the contract has no pattern for, and misses none", () => {
    // The twins say that each side takes every format of the other.
    const twinLines = formats.map(({ name }) => `${lines.indexOf(`// twin ${name}`) + 2}:`);
    expect(found.filter((at) => twinLines.some((line) => at.startsWith(line)))).toStrictEqual([]);
    expect(Object.keys(FORMATS).sort()).toStrictEqual(["email", "slug", "url"]);
  });
  it("PK-017 control: a text that is no format is refused on both sides", () => {
    expect(formats.map(({ at }) => found.includes(at))).toStrictEqual([true, true]);
  });
});
