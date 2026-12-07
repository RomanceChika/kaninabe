import { readRoot as root, readRootJson } from "../../../shared/src/__tests__/read-root.ts";
import { architectureSchema } from "../../../shared/src/schemas.ts";
import type { Architecture } from "../../../shared/src/schemas.ts";
import { sync } from "../sync.ts";
import type { Snapshot } from "../check.ts";

export const architecture: Architecture = architectureSchema.parse({
  tree: readRootJson("arch/v3/module-tree.json"),
  gate: readRootJson("arch/v3/gate-data.json"),
});

const shellFiles = (): Record<string, string> => {
  const files: Record<string, string> = {};
  for (const m of architecture.tree.modules) {
    files[`${m.dir}/SPEC.md`] = `# ${m.name}\n`;
    files[`${m.dir}/src/index.ts`] = "export {};\n";
    for (const unit of m.units) files[`${m.dir}/src/${unit}/index.ts`] = "export {};\n";
  }
  return files;
};

/** The root package.json of a correct tree: the scripts the check `v3-script-direct` reads (brief ST-27, 4.4). */
const rootPackage = (): string =>
  `${JSON.stringify(
    {
      name: "kaninabe",
      scripts: {
        quiet: "node tools/quiet/src/cli.ts",
        "v3:test": "node tools/quiet/src/cli.ts v3:test",
        "v3:typecheck": "node tools/quiet/src/cli.ts v3:typecheck",
        "v3:arch": "node tools/quiet/src/cli.ts v3:arch",
      },
    },
    null,
    2,
  )}\n`;

/** A tracked-file snapshot of a correct tree: the design files, the files `arch sync` writes, 22 shells, the root package.json and one tools file. */
export const greenSnapshot = (): Record<string, string> => ({
  "arch/v3/module-tree.json": root("arch/v3/module-tree.json"),
  "arch/v3/gate-data.json": root("arch/v3/gate-data.json"),
  "arch/v3/interfaces.md": root("arch/v3/interfaces.md"),
  ...sync(architecture),
  ...shellFiles(),
  "package.json": rootPackage(),
  "tools/arch/src/cli.ts": 'import { run } from "./run.ts";\nrun();\n',
  "tools/arch/src/run.ts": "export const run = (): void => {};\n",
  "tools/tsconfig.json": "{}\n",
  // Frozen trees hold code that names modules and calls require; `arch check` must not read it (tracked files outside the v3 tree).
  "framework/runtime/src/legacy.ts": 'import "@kaninabe/spec";\nconst fs = require("node:fs");\n',
  "legacy/spec-tools/lib/old.ts": 'import "../../../compiler/spec/src/index.ts";\nimport "@kaninabe/lower/query";\n',
});

export const withFile = (s: Snapshot, path: string, content: string): Snapshot => ({ ...s, [path]: content });

export const withoutFile = (s: Snapshot, path: string): Snapshot =>
  Object.fromEntries(Object.entries(s).filter(([name]) => name !== path));

export const withoutTree = (s: Snapshot, dir: string): Snapshot =>
  Object.fromEntries(Object.entries(s).filter(([path]) => path !== dir && !path.startsWith(`${dir}/`)));

export const edit = (s: Snapshot, path: string, change: (text: string) => string): Snapshot => {
  const text = s[path];
  if (text === undefined) throw new Error(`fixture has no ${path}`);
  return withFile(s, path, change(text));
};
