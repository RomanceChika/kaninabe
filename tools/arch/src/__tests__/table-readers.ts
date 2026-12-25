import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { architectureSchema } from "../../../shared/src/schemas.ts";
import type { Architecture } from "../../../shared/src/schemas.ts";
import { architecture } from "./fixtures.ts";

export const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

type Row = Record<string, unknown>;
const looseTree = z.looseObject({ modules: z.array(z.looseObject({ name: z.string() })), unitImports: z.record(z.string(), z.unknown()) });

/** The real table as plain JSON, not yet read by any reader under test. */
export const rawTree = (): z.infer<typeof looseTree> => looseTree.parse(JSON.parse(readRoot("arch/v3/module-tree.json")));

/** The real table with the row of one module changed. */
export const treeRow = (module: string, change: (row: Row) => Row): z.infer<typeof looseTree> => {
  const tree = rawTree();
  return { ...tree, modules: tree.modules.map((m) => (m.name === module ? { name: module, ...change(m) } : m)) };
};

export const without = (row: Row, ...keys: string[]): Row => Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key)));

/** The architecture of a changed table, read by the schema of arch. */
export const architectureWith = (tree: unknown): Architecture => architectureSchema.parse({ tree, gate: architecture.gate });

/** Runs the real `module-tree-check.py` on a table. */
export const python = (tree: unknown): { status: number | null; out: string; err: string } => {
  const dir = mkdtempSync(path.join(tmpdir(), "tree-"));
  try {
    const file = path.join(dir, "module-tree.json");
    writeFileSync(file, JSON.stringify(tree));
    const run = spawnSync("python3", ["arch/v3/module-tree-check.py", file], { cwd: ROOT, encoding: "utf8" });
    return { status: run.status, out: run.stdout, err: run.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
