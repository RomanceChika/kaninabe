import { describe, expect, it } from "vitest";
import { sync } from "../sync.ts";
import { architecture } from "./fixtures.ts";

const files = sync(architecture);
const json = (path: string): Record<string, unknown> => {
  const text = files[path];
  if (text === undefined) throw new Error(`sync wrote no ${path}`);
  return JSON.parse(text) as Record<string, unknown>;
};
const modules = architecture.tree.modules;

describe("arch sync (brief S0-1a, 3 and 12)", () => {
  it("writes exactly the generated files: architecture.json, the alias map, the base and root tsconfig, one tsconfig per module", () => {
    const expected = [
      "architecture.json",
      "tsconfig.base.json",
      "tsconfig.json",
      "vitest.v3.aliases.json",
      ...modules.map((m) => `${m.dir}/tsconfig.json`),
    ].sort();
    expect(Object.keys(files).sort()).toEqual(expected);
  });

  it("writes architecture.json as { tree, gate } with two spaces and a final newline", () => {
    expect(files["architecture.json"]).toBe(`${JSON.stringify({ tree: architecture.tree, gate: architecture.gate }, null, 2)}\n`);
  });

  it("is deterministic and writes a final newline in every file", () => {
    expect(sync(architecture)).toEqual(files);
    for (const text of Object.values(files)) expect(text.endsWith("\n")).toBe(true);
  });

  it("makes the root tsconfig reference the 22 module directories and tools, no more", () => {
    const refs = (json("tsconfig.json")["references"] as { path: string }[]).map((r) => r.path);
    expect(refs).toEqual([...modules.map((m) => m.dir), "tools"]);
    expect(refs).toHaveLength(23);
  });

  it("makes the references of a module exactly its imports row, as relative paths", () => {
    for (const m of modules) {
      const up = "../".repeat(m.dir.split("/").length);
      const expected = m.imports.map((name) => {
        const target = modules.find((x) => x.name === name);
        if (target === undefined) throw new Error(`no module ${name}`);
        return `${up}${target.dir}`;
      });
      const refs = (json(`${m.dir}/tsconfig.json`)["references"] as { path: string }[] | undefined) ?? [];
      expect(refs.map((r) => r.path)).toEqual(expected);
    }
  });

  it("makes every project composite, declaration-only, with output and build info under .build/", () => {
    for (const m of modules) {
      const options = json(`${m.dir}/tsconfig.json`)["compilerOptions"] as Record<string, unknown>;
      const up = "../".repeat(m.dir.split("/").length);
      expect(options["composite"]).toBe(true);
      expect(options["emitDeclarationOnly"]).toBe(true);
      expect(options["outDir"]).toBe(`${up}.build/${m.dir}`);
      expect(options["tsBuildInfoFile"]).toBe(`${up}.build/${m.dir}/tsconfig.tsbuildinfo`);
    }
  });

  it("keeps reference/ out of the project of conformance", () => {
    expect(json("conformance/tsconfig.json")["exclude"]).toContain("reference");
  });

  it("holds the compiler settings of brief 12.2 in tsconfig.base.json", () => {
    const options = json("tsconfig.base.json")["compilerOptions"] as Record<string, unknown>;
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

  it("maps every module name and every named unit to its entry, in tsconfig paths and in the alias map alike", () => {
    const expected: Record<string, string> = {};
    for (const m of modules) {
      expected[`@kaninabe/${m.name}`] = `${m.dir}/src/index.ts`;
      for (const unit of m.units) expected[`@kaninabe/${m.name}/${unit}`] = `${m.dir}/src/${unit}/index.ts`;
    }
    expect(Object.keys(expected)).toHaveLength(22 + 36);
    expect(json("vitest.v3.aliases.json")).toEqual(expected);
    const paths = (json("tsconfig.base.json")["compilerOptions"] as { paths: Record<string, string[]> }).paths;
    expect(Object.fromEntries(Object.entries(paths).map(([name, list]) => [name, list[0]]))).toEqual(expected);
  });
});
