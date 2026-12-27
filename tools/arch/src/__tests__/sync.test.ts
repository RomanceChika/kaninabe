import { describe, expect, it } from "vitest";
import { z } from "zod";
import { sync } from "../sync.ts";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { architecture } from "./fixtures.ts";

const files = sync(architecture);
const modules = architecture.tree.modules;

const tsconfigSchema = z.looseObject({
  compilerOptions: z.looseObject({ paths: z.record(z.string(), z.array(z.string())).optional() }).optional(),
  references: z.array(z.strictObject({ path: z.string() })).optional(),
  exclude: z.array(z.string()).optional(),
});
const aliasesSchema = z.record(z.string(), z.string());

const text = (path: string): string => {
  const written = files[path];
  if (written === undefined) throw new Error(`sync wrote no ${path}`);
  return written;
};
const tsconfig = (path: string): z.infer<typeof tsconfigSchema> => tsconfigSchema.parse(JSON.parse(text(path)));
const referencePaths = (path: string): string[] => (tsconfig(path).references ?? []).map((r) => r.path);
/** From a module directory back to the root: `compiler/base` is `../../`. */
const up = (dir: string): string => "../".repeat(dir.split("/").length);

describe("arch sync (brief S0-1a, 3 and 12)", () => {
  it("writes exactly the generated files: architecture.json, the alias map, the base and root tsconfig, one tsconfig per module, and one package.json for each of compiler/, packages/ and conformance/", () => {
    const expected = [
      "architecture.json",
      "tsconfig.base.json",
      "tsconfig.json",
      "vitest.v3.aliases.json",
      ...modules.map((m) => `${m.dir}/tsconfig.json`),
      "compiler/package.json",
      "packages/package.json",
      "conformance/package.json",
    ].sort();
    expect(Object.keys(files).sort()).toEqual(expected);
  });

  it("writes architecture.json as { tree, gate } with two spaces and a final newline", () => {
    expect(text("architecture.json")).toBe(`${JSON.stringify({ tree: architecture.tree, gate: architecture.gate }, null, 2)}\n`);
  });

  it("is deterministic and writes a final newline in every file", () => {
    expect(sync(architecture)).toEqual(files);
    for (const written of Object.values(files)) expect(written.endsWith("\n")).toBe(true);
  });

  it("writes the package.json of the three top directories as a private ES module, nothing else (R119)", () => {
    for (const top of ["compiler", "packages", "conformance"]) {
      expect(text(`${top}/package.json`)).toBe('{\n  "private": true,\n  "type": "module"\n}\n');
    }
  });

  it("makes the root tsconfig reference the 22 module directories and tools, no more", () => {
    const refs = referencePaths("tsconfig.json");
    expect(refs).toEqual([...modules.map((m) => m.dir), "tools"]);
    expect(refs).toHaveLength(23);
  });

  it("makes the references of a module exactly its imports row, as relative paths", () => {
    for (const m of modules) {
      const expected = m.imports.map((name) => {
        const target = modules.find((x) => x.name === name);
        if (target === undefined) throw new Error(`no module ${name}`);
        return `${up(m.dir)}${target.dir}`;
      });
      expect(referencePaths(`${m.dir}/tsconfig.json`)).toEqual(expected);
    }
  });

  it("makes every project composite, declaration-only, with output and build info under .build/", () => {
    for (const m of modules) {
      const options = tsconfig(`${m.dir}/tsconfig.json`).compilerOptions;
      expect(options).toMatchObject({
        composite: true,
        emitDeclarationOnly: true,
        outDir: `${up(m.dir)}.build/${m.dir}`,
        tsBuildInfoFile: `${up(m.dir)}.build/${m.dir}/tsconfig.tsbuildinfo`,
      });
    }
  });

  it("keeps reference/ out of the project of conformance", () => {
    expect(tsconfig("conformance/tsconfig.json").exclude).toContain("reference");
  });

  it("holds the compiler settings of brief 12.2 in tsconfig.base.json, and no baseUrl: a name is looked up from the root by no setting", () => {
    const options = tsconfig("tsconfig.base.json").compilerOptions;
    expect(Object.keys(options ?? {})).not.toContain("baseUrl");
    expect(options).toMatchObject({
      module: "NodeNext",
      moduleResolution: "NodeNext",
      target: "ES2023",
      strict: true,
      exactOptionalPropertyTypes: true,
      noUncheckedIndexedAccess: true,
      verbatimModuleSyntax: true,
      allowImportingTsExtensions: true,
    });
  });

  it("maps every root name the table keeps, every named unit and every entry to its index file, in tsconfig paths and in the alias map alike", () => {
    const expected: Record<string, string> = {};
    for (const m of modules) {
      if (!("root" in m)) expected[`@kaninabe/${m.name}`] = `${m.dir}/src/index.ts`;
      for (const sub of [...m.units, ...(m.entries ?? [])]) expected[`@kaninabe/${m.name}/${sub}`] = `${m.dir}/src/${sub}/index.ts`;
    }
    expect(Object.keys(expected)).toHaveLength(21 + 36 + 39);
    expect(aliasesSchema.parse(JSON.parse(text("vitest.v3.aliases.json")))).toEqual(expected);
    const paths = tsconfig("tsconfig.base.json").compilerOptions?.paths ?? {};
    expect(Object.fromEntries(Object.entries(paths).map(([name, list]) => [name, list]))).toEqual(
      Object.fromEntries(Object.entries(expected).map(([name, entry]) => [name, [`./${entry}`]])),
    );
  });
});

describe("arch sync, a table that does not hold together", () => {
  it("stops on an import of a module that is not in the table", () => {
    const [first, ...rest] = modules;
    if (first === undefined) throw new Error("no module");
    const broken = { ...architecture, tree: { ...architecture.tree, modules: [{ ...first, imports: ["nope"] }, ...rest] } };
    expect(() => sync(broken)).toThrow("module contract imports nope, which is not in the table");
  });
});

describe("sync against the committed files", () => {
  it("writes, byte for byte, what is committed (the expected outputs of this change)", () => {
    for (const [path, content] of Object.entries(files)) expect(readRoot(path), path).toBe(content);
  });
});
