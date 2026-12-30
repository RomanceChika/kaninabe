import { appendFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { listedPaths, parseGlobs } from "../ai-tool-config.ts";
import { LINE_NO_RECORD, repos } from "../collect/__tests__/repo.ts";
import type { Files } from "../collect/__tests__/repo.ts";
import { SECURITY_PATHS, securityPaths } from "../security-paths.ts";
import { unitBrief, judged, pr, tables } from "./judge-repo.ts";
import { fake } from "./support.ts";

vi.mock("../ready.table.ts", async (load) => (await import("./not-asked.ts")).withMadeUp(await load<object>()));

const make = repos();
const TABLE = "tools/gate/security-paths.tsv";
const CONFIG = "tools/gate/ai-tool-config.tsv";
const PREFIX = "security-path: ";

type Judged = ReturnType<typeof judged>;
const lines = (result: Judged): string[] => result.out.filter((line) => line.startsWith(PREFIX));
const others = (result: Judged): string[] => result.out.filter((line) => !line.startsWith(PREFIX));

/** The run on the pull request of `judge-repo.ts`, which changes one source of `tools/gate/src/` and its test, with this table in the base. */
const onPr = (table: string | Buffer | null, variant: Parameters<typeof pr>[1] = {}): Judged => {
  const repo = make();
  tables(repo, { [TABLE]: table });
  const [base, head] = pr(repo, variant);
  return judged(repo, base, head);
};

/** The run on one commit that has no record file. */
const onDiff = (table: string, before: Files, change: Files): Judged => {
  const repo = make();
  tables(repo, { [TABLE]: table });
  const base = repo.commit({ "base.txt": "b\n", ...before });
  return judged(repo, base, repo.commit(change));
};

/** The run on a pull request that rewrites (or, with `null`, deletes) the table that its base tracks, and how git names that change. */
const onTableChange = (inBase: string, inHead: string | null): { readonly result: Judged; readonly status: string } => {
  const repo = make();
  tables(repo, { [TABLE]: inBase });
  appendFileSync(path.join(repo.gitDir, "info", "exclude"), `!${TABLE}\n`); // the table is a tracked file of the base and of this pull request
  const [base, head] = pr(repo, { basis: { [TABLE]: inHead } });
  tables(repo, { [TABLE]: inBase }); // the gate runs in a checkout of the base
  return { result: judged(repo, base, head), status: repo.git("diff", "--name-status", base, head, "--", TABLE) };
};

/** The change of the table is configuration that no round of either reviewer names: red, and not "could not run". */
const expectConfigRound = (result: Judged): void => {
  expect(result.out).toContain(`ai-tool-config: ${TABLE}`);
  for (const role of ["reviewer-a", "reviewer-b"]) expect(result.out).toContainEqual(expect.stringMatching(new RegExp(`^config-round ${role}: .*security-paths\\.tsv`)));
  expect(result.out.at(-1)).toBe("gate judge: red");
  expect(result.code).toBe(1);
};

const HIT = "tools/gate/src/a.ts\tcode of a gate\n";
const MISS = "elsewhere/**\tanother place\n";

describe("gate judge names the paths of the diff that the table of security paths lists (ST-159)", () => {
  it("prints the path and the reason before the last line of a green run, and changes nothing else", () => {
    const hit = onPr(HIT);
    const miss = onPr(MISS);
    expect(hit.out.slice(-2)).toEqual([`${PREFIX}tools/gate/src/a.ts: code of a gate`, "gate judge: green"]);
    expect(hit.code).toBe(0);
    expect(lines(hit)).toHaveLength(1);
    expect(others(hit)).toEqual(miss.out);
    expect(miss.code).toBe(0);
  });

  it("prints the same line in a red run, whose findings and exit code stay", () => {
    const hit = onPr(HIT, { without: "intent" });
    const miss = onPr(MISS, { without: "intent" });
    expect(hit.out.slice(-2)).toEqual([`${PREFIX}tools/gate/src/a.ts: code of a gate`, "gate judge: red"]);
    expect(hit.code).toBe(1);
    expect(others(hit)).toEqual(miss.out);
    expect(miss.code).toBe(1);
  });

  it("prints nothing for a diff of documents under the real table", () => {
    expect(lines(onDiff(readRoot(TABLE), {}, { "docs/notes.md": "text\n", "README.md": "text\n" }))).toEqual([]);
  });

  it("prints one line for a path that two rows list, with the reasons in the order of the rows", () => {
    const result = onPr("tools/gate/**\tz first\nelsewhere/**\tnot this\ntools/gate/src/a.ts\ta second\n");
    expect(lines(result)).toContain(`${PREFIX}tools/gate/src/a.ts: z first; a second`);
    expect(lines(result).filter((line) => line.startsWith(`${PREFIX}tools/gate/src/a.ts: `))).toHaveLength(1);
  });

  it("prints the line when the pull request has no record file", () => {
    const result = onDiff("src/**\tsource\n", {}, { "src/a.ts": "text\n" });
    expect(result.out).toContain(LINE_NO_RECORD);
    expect(lines(result)).toEqual([`${PREFIX}src/a.ts: source`]);
    expect(result.out.at(-1)).toBe("gate judge: red");
    expect(result.code).toBe(1);
  });

  it("prints the old path of a rename and a deleted path", () => {
    const before = { "src/a.ts": "one\n", "src/b.ts": "two\n" };
    expect(lines(onDiff("src/**\tsource\n", before, { "src/a.ts": null, "moved/a.ts": "one\n" }))).toEqual([`${PREFIX}src/a.ts: source`]);
    expect(lines(onDiff("src/**\tsource\n", before, { "src/b.ts": null }))).toEqual([`${PREFIX}src/b.ts: source`]);
  });

  it("prints a file that takes the place of the folder of a trailing /**", () => {
    expect(lines(onDiff("src/**\tsource\n", {}, { src: "a file\n" }))).toEqual([`${PREFIX}src: source`]);
  });

  it("looks at the paths of the diff alone: a brief that says that the change is not strict changes no line", () => {
    const plain = onPr(HIT);
    const said = onPr(HIT, { brief: unitBrief().replace("judged", "not strict and touches no security path") });
    expect(lines(said)).toEqual(lines(plain));
    expect(said.code).toBe(0);
  });

  it.each([
    ["missing", null, " is missing or unreadable"],
    ["empty", "", ": expected LF-terminated rows without CR or NUL"],
    ["no final LF", "a\treason", ": expected LF-terminated rows without CR or NUL"],
    ["CR", "a\treason\r\n", ": expected LF-terminated rows without CR or NUL"],
    ["NUL", "a\trea\0son\n", ": expected LF-terminated rows without CR or NUL"],
    ["a byte that is not UTF-8", Buffer.from([0x61, 9, 0xff, 10]), " is missing or unreadable"],
    ["one field", "a\n", ": invalid or duplicate entry on line 1"],
    ["three fields", "a\tb\tc\n", ": invalid or duplicate entry on line 1"],
    ["an empty glob", "\treason\n", ": invalid or duplicate entry on line 1"],
    ["an empty reason", "a\t\n", ": invalid or duplicate entry on line 1"],
    ["a glob that is not readable", "a/../b\treason\n", ": invalid or duplicate entry on line 1"],
    ["a blank line", "a\treason\n\n", ": invalid or duplicate entry on line 2"],
    ["a glob given twice", "a\tone\nb\ttwo\na\tthree\n", ": invalid or duplicate entry on line 3"],
  ] as const)("could not run when the table of the base is not readable: %s", (_name, table, reason) => {
    const result = onPr(table);
    expect(result.out.slice(-2)).toEqual([
      `gate security-paths: could not run (${TABLE}${reason})`,
      "gate judge: could not run",
    ]);
    expect(result.code).toBe(2);
    expect(lines(result)).toEqual([]);
  });

  it("could not run, and is not red, when the table is not readable and another gate is red", () => {
    const result = onPr(null, { without: "intent" });
    expect(result.out.some((line) => line.startsWith("intent-"))).toBe(true);
    expect(result.out.at(-1)).toBe("gate judge: could not run");
    expect(result.code).toBe(2);
  });

  it("judges a rewrite of the table by the table of the base, and asks for a round that names it in config", () => {
    const { result, status } = onTableChange("tools/gate/src/a.ts\ta row of the base\n", "none\tnothing\n");
    expect(status).toBe(`M\t${TABLE}`);
    expect(lines(result)).toEqual([`${PREFIX}tools/gate/src/a.ts: a row of the base`]);
    expectConfigRound(result);
  });

  it("judges a diff that deletes the table by the table of the base, and asks for a round that names it in config", () => {
    const { result, status } = onTableChange("tools/gate/**\ta row of the base\n", null);
    expect(status).toBe(`D\t${TABLE}`);
    expect(lines(result)).toContain(`${PREFIX}${TABLE}: a row of the base`);
    expect(lines(result)).toContain(`${PREFIX}tools/gate/src/a.ts: a row of the base`);
    expectConfigRound(result);
  });
});

/** Every row of the real table, by what it guards, with one path that it lists. */
const ROWS = [
  ["sql", "compiler/emit/src/sql/**", "compiler/emit/src/sql/index.ts"],
  ["migration", "compiler/emit/src/migrations/**", "compiler/emit/src/migrations/index.ts"],
  ["access", "compiler/spec/src/access/**", "compiler/spec/src/access/index.ts"],
  ["access", "compiler/lower/src/access/**", "compiler/lower/src/access/index.ts"],
  ["access", "compiler/rules/src/access/**", "compiler/rules/src/access/index.ts"],
  ["access", "compiler/base/src/findings/**", "compiler/base/src/findings/index.ts"],
  ["access", "compiler/expr/src/**", "compiler/expr/src/index.ts"],
  ["access", "compiler/spec/src/syntax/**", "compiler/spec/src/syntax/index.ts"],
  ["access", "compiler/spec/src/product/**", "compiler/spec/src/product/index.ts"],
  ["access", "compiler/spec/src/domain/**", "compiler/spec/src/domain/index.ts"],
  ["access", "compiler/spec/src/data/**", "compiler/spec/src/data/index.ts"],
  ["access", "compiler/spec/src/model/**", "compiler/spec/src/model/index.ts"],
  ["access", "compiler/lower/src/schema/**", "compiler/lower/src/schema/index.ts"],
  ["access", "compiler/lower/src/query/**", "compiler/lower/src/query/index.ts"],
  ["access", "compiler/lower/src/catalog/**", "compiler/lower/src/catalog/index.ts"],
  ["access", "compiler/lower/src/operation/**", "compiler/lower/src/operation/index.ts"],
  ["access", "compiler/lower/src/locks/**", "compiler/lower/src/locks/index.ts"],
  ["access", "compiler/plan/src/**", "compiler/plan/src/index.ts"],
  ["access", "packages/contract/src/plan/**", "packages/contract/src/plan/index.ts"],
  ["identity", "packages/runtime/src/actor/**", "packages/runtime/src/actor/wire/index.ts"],
  ["identity", "packages/runtime/src/permission/**", "packages/runtime/src/permission/index.ts"],
  ["access", "packages/runtime/src/engine/**", "packages/runtime/src/engine/index.ts"],
  ["access", "packages/runtime/src/executor/**", "packages/runtime/src/executor/index.ts"],
  ["identity", "packages/adapters/postgrest/src/**", "packages/adapters/postgrest/src/index.ts"],
  ["identity", "packages/adapters/supabase-session/src/**", "packages/adapters/supabase-session/src/index.ts"],
  ["identity", "framework/runtime/src/operation/actor/**", "framework/runtime/src/operation/actor/wire-identity.ts"],
  ["identity", "framework/runtime/src/operation/_template/actor.ts", "framework/runtime/src/operation/_template/actor.ts"],
  ["identity", "framework/runtime/src/operation/_template/actor-roles.ts", "framework/runtime/src/operation/_template/actor-roles.ts"],
  ["identity", "framework/runtime/src/operation/_template/run-plan-args.ts", "framework/runtime/src/operation/_template/run-plan-args.ts"],
  ["identity", "framework/runtime/src/operation/_template/run-plan-decide-core.ts", "framework/runtime/src/operation/_template/run-plan-decide-core.ts"],
  ["identity", "framework/runtime/src/operation/_template/run-plan-decide.ts", "framework/runtime/src/operation/_template/run-plan-decide.ts"],
  ["identity", "framework/runtime/src/operation/_template/run-plan.ts", "framework/runtime/src/operation/_template/run-plan.ts"],
  ["identity", "framework/runtime/src/operation/_template/transition.ts", "framework/runtime/src/operation/_template/transition.ts"],
  ["identity", "framework/runtime/src/operation/_template/update.ts", "framework/runtime/src/operation/_template/update.ts"],
  ["identity", "framework/runtime/src/operation/_template/update-fields.ts", "framework/runtime/src/operation/_template/update-fields.ts"],
  ["identity", "framework/runtime/src/inbound/run-inbound.ts", "framework/runtime/src/inbound/run-inbound.ts"],
  ["identity", "framework/adapters/postgrest/src/**", "framework/adapters/postgrest/src/rpc/identity-args.ts"],
  ["identity", "framework/adapters/supabase-session/src/**", "framework/adapters/supabase-session/src/session-client.ts"],
  ["sql", "legacy/spec-tools/lib/sql/**", "legacy/spec-tools/lib/sql/rls-predicate.ts"],
  ["migration", "legacy/spec-tools/lib/generate/render/code-api-base.ts", "legacy/spec-tools/lib/generate/render/code-api-base.ts"],
  ["migration", "legacy/spec-tools/lib/generate/render/code-api-views.ts", "legacy/spec-tools/lib/generate/render/code-api-views.ts"],
  ["migration", "legacy/spec-tools/lib/generate/render/code-ddl.ts", "legacy/spec-tools/lib/generate/render/code-ddl.ts"],
  ["migration", "legacy/spec-tools/lib/generate/render/code-grants.ts", "legacy/spec-tools/lib/generate/render/code-grants.ts"],
  ["migration", "legacy/spec-tools/lib/generate/render/code-inbound-rpc.ts", "legacy/spec-tools/lib/generate/render/code-inbound-rpc.ts"],
  ["migration", "legacy/spec-tools/lib/generate/render/code-rls-policies.ts", "legacy/spec-tools/lib/generate/render/code-rls-policies.ts"],
  ["migration", "legacy/spec-tools/lib/generate/render/code-rpc-bodies.ts", "legacy/spec-tools/lib/generate/render/code-rpc-bodies.ts"],
  ["migration", "legacy/spec-tools/lib/generate/render/code-usecase-rpc.ts", "legacy/spec-tools/lib/generate/render/code-usecase-rpc.ts"],
  ["sql", "legacy/spec-tools/lib/generate/render/usecase-rpc-resend.ts", "legacy/spec-tools/lib/generate/render/usecase-rpc-resend.ts"],
  ["sql", "legacy/spec-tools/lib/generate/render/usecase-sql.ts", "legacy/spec-tools/lib/generate/render/usecase-sql.ts"],
  ["migration", "supabase/migrations/**", "supabase/migrations/20260912110101_policies_holds.sql"],
  ["guard", "scripts/scan-*", "scripts/scan-public.sh"],
  ["guard", ".gitleaks*", ".gitleaksignore"],
  ["guard", "scripts/push-*", "scripts/push-gate.sh"],
  ["guard", "scripts/range-id.sh", "scripts/range-id.sh"],
  ["guard", "scripts/repo-context.sh", "scripts/repo-context.sh"],
  ["guard", "scripts/neutral-git.sh", "scripts/neutral-git.sh"],
  ["guard", "scripts/check-workflows.mjs", "scripts/check-workflows.mjs"],
  ["guard", "scripts/privileged-workflows.tsv", "scripts/privileged-workflows.tsv"],
  ["guard", "scripts/required-contexts.tsv", "scripts/required-contexts.tsv"],
  ["guard", "scripts/classify-paths.sh", "scripts/classify-paths.sh"],
  ["guard", "scripts/check-basis-record.sh", "scripts/check-basis-record.sh"],
  ["guard", "scripts/check-review-record.sh", "scripts/check-review-record.sh"],
  ["guard", "scripts/strip-pr-signature.sh", "scripts/strip-pr-signature.sh"],
  ["guard", "basis-paths.tsv", "basis-paths.tsv"],
  ["guard", "architecture.json", "architecture.json"],
  ["guard", "arch/v3/rider-paths.json", "arch/v3/rider-paths.json"],
  ["guard", "tools/shared/**", "tools/shared/src/path-class.ts"],
  ["workflows", ".github/**", ".github/workflows/pr-gate.yml"],
  ["gate", "tools/gate/**", "tools/gate/src/judge.ts"],
  ["gate", ".githooks/**", ".githooks/pre-push"],
  ["bindings", "bindings.yaml", "bindings.yaml"],
] as const;

describe("the real table of security paths (ST-159)", () => {
  const real = readRoot(TABLE);
  const diffOf = (...paths: string[]) => paths.map((name) => ({ path: name, mode: "100644" }));
  const listed = (...paths: string[]) => securityPaths(fake({ [TABLE]: real }).io, diffOf(...paths));

  it("is where the gate reads it, and every row is readable, not repeated, and has an example here", () => {
    expect(SECURITY_PATHS).toBe(TABLE);
    listed();
    expect(real.slice(0, -1).split("\n").map((line) => line.split("\t")[0])).toEqual(ROWS.map(([, glob]) => glob));
  });

  it.each(ROWS)("%s: the row %s lists %s", (_kind, glob, example) => {
    const reason = real.split("\n").find((line) => line.startsWith(`${glob}\t`))?.split("\t")[1];
    expect(listed(example).get(example)).toContain(reason);
  });

  it("has a row for each kind of security path", () => {
    expect(new Set(ROWS.map(([kind]) => kind))).toEqual(new Set(["sql", "access", "identity", "guard", "workflows", "migration", "gate", "bindings"]));
  });

  it("stays narrow: other paths beside the listed ones are not listed", () => {
    expect([...listed("docs/notes.md", "docs/rules/process/common/development-flow.md", "records/ST-1.json", "compiler/emit/src/docs/index.ts", "compiler/lower/src/screens/index.ts", "compiler/spec/src/ui/index.ts", "packages/runtime/src/url/index.ts", "packages/adapters/log-axiom/src/index.ts", "arch/v3/interfaces.md", "tools/book/src/cli.ts", "legacy/spec-tools/lib/screen/run.ts", "package.json").keys()]).toEqual([]);
  });

  it.each([
    "compiler/base/src/artifact/index.ts",
    "compiler/spec/src/index.ts",
    "packages/contract/src/test-data/index.ts",
    "packages/runtime/src/refusal/index.ts",
    "packages/runtime/src/ports/index.ts",
    "packages/runtime/src/result/index.ts",
    "packages/testkit/src/index.ts",
    "conformance/src/index.ts",
  ])("does not list %s, which decides nothing, emits no SQL and holds no premise of a decision (ST-201)", (path) => {
    expect(listed(path).size).toBe(0);
  });

  it("is on the list of configuration that a reviewer reads as code", () => {
    expect([...listedPaths(parseGlobs(readRoot(CONFIG)), diffOf(TABLE))]).toEqual([TABLE]);
  });
});
