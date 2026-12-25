import type { Architecture, ModuleRow } from "../../shared/src/schemas.ts";

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

/** From a directory back to the repository root: `compiler/base` is `../../`. */
const up = (dir: string): string => "../".repeat(dir.split("/").length);

const BASE_OPTIONS = {
  module: "NodeNext",
  moduleResolution: "NodeNext",
  target: "ES2023",
  strict: true,
  exactOptionalPropertyTypes: true,
  noUncheckedIndexedAccess: true,
  verbatimModuleSyntax: true,
  allowImportingTsExtensions: true,
  skipLibCheck: true,
  baseUrl: ".",
};

/** Name → index file of every module that has a root entry, every named unit and every entry, relative to the repository root. */
const entries = (modules: readonly ModuleRow[]): Record<string, string> => {
  const map: Record<string, string> = {};
  for (const m of modules) {
    if (m.root !== false) map[`@kaninabe/${m.name}`] = `${m.dir}/src/index.ts`;
    for (const sub of [...m.units, ...(m.entries ?? [])]) map[`@kaninabe/${m.name}/${sub}`] = `${m.dir}/src/${sub}/index.ts`;
  }
  return map;
};

/** Directories of other modules that lie inside this module's directory (`conformance` holds `reference`). */
const nested = (m: ModuleRow, modules: readonly ModuleRow[]): string[] =>
  modules.filter((o) => o.dir.startsWith(`${m.dir}/`)).map((o) => o.dir.slice(m.dir.length + 1));

const moduleConfig = (m: ModuleRow, modules: readonly ModuleRow[]): unknown => {
  const root = up(m.dir);
  const references = m.imports.map((name) => {
    const target = modules.find((o) => o.name === name);
    if (target === undefined) throw new Error(`module ${m.name} imports ${name}, which is not in the table`);
    return { path: `${root}${target.dir}` };
  });
  const exclude = nested(m, modules);
  return {
    extends: `${root}tsconfig.base.json`,
    compilerOptions: {
      composite: true,
      emitDeclarationOnly: true,
      outDir: `${root}.build/${m.dir}`,
      tsBuildInfoFile: `${root}.build/${m.dir}/tsconfig.tsbuildinfo`,
    },
    include: ["src"],
    exclude,
    references,
  };
};

/** The first directory of every module (`compiler`, `packages`, `conformance`): each holds one package.json that makes its code ESM (R119). */
const topDirs = (modules: readonly ModuleRow[]): string[] => [...new Set(modules.map((m) => m.dir.split("/").slice(0, 1).join("")))];

/** The files `arch sync` writes: path → text. The only writer of every one of them. */
export const sync = (architecture: Architecture): Record<string, string> => {
  const modules = architecture.tree.modules;
  const aliases = entries(modules);
  const files: Record<string, string> = {
    "architecture.json": json({ tree: architecture.tree, gate: architecture.gate }),
    "vitest.v3.aliases.json": json(aliases),
    "tsconfig.base.json": json({
      compilerOptions: { ...BASE_OPTIONS, paths: Object.fromEntries(Object.entries(aliases).map(([name, entry]) => [name, [entry]])) },
    }),
    "tsconfig.json": json({ files: [], references: [...modules.map((m) => ({ path: m.dir })), { path: "tools" }] }),
  };
  for (const m of modules) files[`${m.dir}/tsconfig.json`] = json(moduleConfig(m, modules));
  for (const top of topDirs(modules)) files[`${top}/package.json`] = json({ private: true, type: "module" });
  return files;
};
